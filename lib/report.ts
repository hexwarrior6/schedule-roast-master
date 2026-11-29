import { dimensions, type Extraction, type Report, type ReviewResult, type CanonicalSchedule } from "./schema";
import { buildTimetable } from "./timetable";
import { scoreTimetable } from "./score";

function creative(value: string | undefined, fallback: string, max: number) {
  const cleaned = value?.trim().replace(/[\u0000-\u001f]/g, "");
  const offTopic = /数据不全|数据不足|字段缺失|时间缺失|周次未知|无法判断|无法分析|暂不评分|识别可信度|字段解析率|OCR|人工核对|图片质量|模型繁忙|周末全休|每天早八|周[一二三四五六日]连续\\s*\\d+\\s*节/;
  const unsafe = /自残|自杀|去死|不吃不喝|不上厕所|膀胱|死亡威胁/;
  if (!cleaned || cleaned.length > max || offTopic.test(cleaned) || unsafe.test(cleaned)) return fallback;
  return cleaned;
}

export function buildReport(
  extraction: Extraction,
  review?: ReviewResult,
  schedule: CanonicalSchedule = buildTimetable(extraction)
): Report {
  const rules = scoreTimetable(schedule);
  const score = rules.score;
  const fallbackTitle = score < 35 ? "大学求生极限赛"
    : score < 55 ? "闹钟的终身会员"
      : score < 75 ? "还能抢救一下" : "摸鱼预备役";
  const title = creative(review?.title, fallbackTitle, 40);
  const summary = creative(review?.summary, rules.summary, 260);
  const fallbackTags = rules.tags;
  const tags = (review?.tags?.length ? review.tags : fallbackTags)
    .slice(0, 5)
    .map((tag, index) => creative(tag, fallbackTags[index % fallbackTags.length], 20));
  const reviews = dimensions.map(([key]) => ({
    key,
    score: rules.metrics[key].score,
    comment: creative(review?.reviews.find(item => item.key === key)?.comment, rules.metrics[key].fact, 180),
  }));
  const advice = (review?.advice?.length ? review.advice : rules.advice)
    .slice(0, 4)
    .map((item, index) => creative(item, rules.advice[index % rules.advice.length], 180));

  const warnings = [...extraction.warnings];
  if (extraction.kind !== "personal") warnings.unshift("候选课程目录按可见安排生成假设性趣味评价，不代表实际选课负担。");

  return {
    status: "ok", kind: extraction.kind, coverage: extraction.coverage,
    courses: extraction.courses, confidence: extraction.confidence,
    warnings: warnings.slice(0, 8), schedule,
    title, summary, score, tags, reviews,
    advice: advice.length ? advice : rules.advice,
  };
}
