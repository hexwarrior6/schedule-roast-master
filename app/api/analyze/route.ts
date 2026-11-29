import { NextResponse } from "next/server";
import OpenAI from "openai";
import { timingSafeEqual } from "node:crypto";
import { SCHEDULE_REVIEW } from "@/lib/prompts";
import { reviewResultSchema } from "@/lib/schema";
import { scoreTimetable } from "@/lib/score";
import { buildReport } from "@/lib/report";
import { resolveAIConfig, completionLimit, providerOptions } from "@/lib/ai-config";
import { detectedImageType, MAX_IMAGE_BYTES } from "@/lib/image";
import { ocrSchema } from "@/lib/recognition/types";
import { bundleSchema, layoutSchema, type Layout } from "@/lib/recognition/round4-types";
import { topologySchema, type OCR, type Topology } from "@/lib/recognition/round5-types";
import { normalizeFrozenSchedule } from "@/lib/recognition/frozen-normalizer";
import { runFrozenV22 } from "@/lib/recognition/frozen-v22";

export const runtime = "nodejs";
export const maxDuration = 120;

const fail = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

function checkCode(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const attempts = new Map<string, { count: number; expires: number }>();
function limited(ip: string) {
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.expires <= now) attempts.delete(key);
  if (attempts.size > 10000) return true;
  const entry = attempts.get(ip);
  if (entry && entry.count >= 5) return true;
  if (entry) entry.count++;
  else attempts.set(ip, { count: 1, expires: now + 60_000 });
  return false;
}

function readJson(form: FormData, key: string, maxLength: number): unknown | null {
  const value = form.get(key);
  if (value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) throw new Error("invalid " + key);
  return JSON.parse(value);
}

export async function POST(request: Request) {
  const expected = process.env.ANALYSIS_ACCESS_CODE;
  if (expected && !checkCode(request.headers.get("x-analysis-code") ?? "", expected)) {
    return fail("访问码无效。", 401);
  }

  const reviewConfig = resolveAIConfig("REVIEW", process.env);
  if (!reviewConfig) return fail("评价模型尚未配置。请检查服务端模型、端点和密钥。", 503);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 4_400_000) return fail("图片或识别辅助数据超过请求限制。", 413);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return fail("请选择图片上传。", 415);
  }

  const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "local";
  if (limited(ip)) return fail("分析请求过于频繁，请稍后再试。", 429);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("无法读取上传文件。", 400);
  }

  const field = form.get("image");
  if (!(field instanceof File) || !field.size) return fail("未收到图片。", 400);
  if (field.size > MAX_IMAGE_BYTES) return fail("图片不能超过 3 MB。", 413);

  const bytes = new Uint8Array(await field.arrayBuffer());
  const mime = detectedImageType(bytes);
  if (!mime || mime !== field.type) return fail("仅支持真实的 JPG、PNG、WebP 图片。", 415);

  const warnings: string[] = [];
  const clientOcrWarning = form.get("ocrWarning");
  if (typeof clientOcrWarning === "string" && clientOcrWarning.trim()) {
    warnings.push(clientOcrWarning.trim().slice(0, 180));
  }

  let ocr: OCR | null = null;
  let layout: Layout | null = null;
  let topology: Topology | null = null;
  try {
    const rawOcr = readJson(form, "ocr", 600_000);
    if (rawOcr !== null) ocr = ocrSchema.parse(rawOcr) as OCR;
  } catch {
    warnings.push("OCR 结果未通过结构校验，已忽略辅助文本并回退到原图识别。");
    ocr = null;
  }

  try {
    const rawLayout = readJson(form, "layout", 350_000);
    if (rawLayout !== null) {
      if (ocr) {
        const parsed = bundleSchema.safeParse({ ocr, layout: rawLayout });
        if (parsed.success) layout = parsed.data.layout;
        else warnings.push("OCR 布局未通过结构校验，已回退到全图上下文。");
      } else {
        const parsed = layoutSchema.safeParse(rawLayout);
        if (parsed.success) layout = parsed.data;
        else warnings.push("OCR 布局未通过结构校验，已回退到全图上下文。");
      }
    }
  } catch {
    layout = null;
    warnings.push("OCR 布局无法安全使用，已回退到全图上下文。");
  }

  try {
    const rawTopology = readJson(form, "topology", 750_000);
    if (rawTopology !== null) {
      const parsed = topologySchema.safeParse(rawTopology);
      if (parsed.success) {
        topology = parsed.data;
        if (ocr) {
          for (const source of [topology.geometry, topology.learned]) {
            for (const cell of source.cells) {
              const [left, top, right, bottom] = cell.bounds;
              if (left < 0 || top < 0 || right > ocr.width || bottom > ocr.height ||
                  right <= left || bottom <= top || cell.lineIds.some(index => index >= ocr!.lines.length)) {
                throw new Error("invalid topology reference");
              }
            }
          }
        }
      } else {
        warnings.push("OCR 单元格结构未通过校验，已仅使用可用文字和原图。");
      }
    }
  } catch {
    topology = null;
    warnings.push("OCR 单元格结构无法安全使用，已回退到原图和可用 OCR 文字。");
  }

  if (!ocr) warnings.push("OCR 辅助识别不可用，本次由视觉模型直接读取原图；请重点核对星期、节次和周次。");

  let stage = "OCR 与视觉联合识别";
  const deadline = Date.now() + 108_000;
  try {
    const recognized = await runFrozenV22(bytes, ocr, layout, topology, request);
    if (recognized.finishReason !== "stop" || !recognized.rawModelOutput ||
        typeof recognized.rawModelOutput !== "object" || Array.isArray(recognized.rawModelOutput)) {
      const reason = recognized.finishReason;
      console.warn("Recognition output incomplete", {
        model: recognized.model,
        finishReason: reason,
        promptTokens: recognized.promptTokens,
        completionTokens: recognized.completionTokens,
      });
      return fail(reason === "length"
        ? "视觉模型输出达到 Token 上限，请重试或换一张清晰图片。"
        : "视觉模型未返回可解析的完整课表，请稍后重试。", 502);
    }

    const raw = recognized.rawModelOutput as Record<string, unknown>;
    if (raw.status === "unreadable") {
      return fail(typeof raw.reason === "string" ? raw.reason : "图片中没有可确认的课表内容。", 422);
    }

    const normalized = normalizeFrozenSchedule(raw, recognized.assessment);
    if (!normalized.schedule || !normalized.extraction) {
      console.warn("Frozen schedule normalization failed", {
        model: recognized.model,
        unresolvedCount: normalized.unresolved.length,
        conflictCount: normalized.conflicts.length,
      });
      return fail("识别结果无法形成可确认的课程记录，请上传更清晰或更完整的课表图片。", 502);
    }

    const extraction = normalized.extraction;
    if (!recognized.structuredEvidenceAvailable) {
      warnings.push("未获得足够可靠的星期与单元格结构证据，已回退到整图和 OCR 上下文；请核对星期定位。");
      extraction.confidence = "low";
    }
    warnings.push(...recognized.warnings);
    if (Math.min(recognized.imageWidth, recognized.imageHeight) < 600) {
      warnings.push("原图分辨率较低，局部放大不能恢复缺失的文字细节，请核对课程名称和节次。");
      if (extraction.confidence === "high") extraction.confidence = "medium";
    }
    extraction.warnings = [...warnings, ...extraction.warnings].slice(0, 8);

    const schedule = normalized.schedule;
    const facts = scoreTimetable(schedule);
    stage = "文本评价";
    if (deadline - Date.now() < 8_000) {
      return NextResponse.json(buildReport(extraction, undefined, schedule), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const reviewClient = new OpenAI({
      apiKey: reviewConfig.apiKey,
      baseURL: reviewConfig.baseURL,
      timeout: 50_000,
      maxRetries: 0,
    });
    const reviewCompletion = await reviewClient.chat.completions.create({
      model: reviewConfig.model,
      messages: [
        { role: "system", content: SCHEDULE_REVIEW },
        { role: "user", content: JSON.stringify({ facts: { score: facts.score, summary: facts.summary, metrics: facts.metrics } }) },
      ],
      ...completionLimit(reviewConfig, 6500),
      ...providerOptions(reviewConfig),
    }, {
      signal: request.signal,
      timeout: Math.min(50_000, Math.max(1_000, deadline - Date.now())),
    }).catch(() => null);

    if (!reviewCompletion) {
      return NextResponse.json(buildReport(extraction, undefined, schedule), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const reviewRaw = reviewCompletion.choices?.[0]?.message?.content?.trim();
    const reason = reviewCompletion.choices?.[0]?.finish_reason;
    if (!reviewRaw || reason === "length" || reason === "content_filter" || String(reason) === "error") {
      console.warn("Review completion incomplete", {
        stage,
        model: reviewConfig.model,
        finishReason: reason,
      });
      return NextResponse.json(buildReport(extraction, undefined, schedule), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    let reviewJson: unknown;
    try {
      reviewJson = JSON.parse(reviewRaw
        .replace(/^\x60\x60\x60(?:json)?\s*/i, "")
        .replace(/\s*\x60\x60\x60$/, "")
        .trim());
    } catch {
      return NextResponse.json(buildReport(extraction, undefined, schedule), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const review = reviewResultSchema.safeParse(reviewJson);
    if (!review.success) {
      console.warn("AI review schema invalid", { model: reviewConfig.model });
      return NextResponse.json(buildReport(extraction, undefined, schedule), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    return NextResponse.json(buildReport(extraction, review.data, schedule), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof OpenAI.APIError && error.status === 429) {
      return fail(stage + "模型繁忙或免费额度不足，请稍后重试。", 503);
    }
    console.warn("AI stage failed", {
      stage,
      status: error instanceof OpenAI.APIError ? error.status : undefined,
    });
    return fail(stage + "暂时失败，请稍后重试或检查服务配置。", 502);
  }
}
