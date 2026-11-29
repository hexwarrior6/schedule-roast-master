 # Round 5.2 — lossless post-processing comparison

Preview page: /recognition-lab-52.

## Experimental design

Each image is processed once by the frozen Round 5.1 V22 route. The same raw VLM response is passed to three strategies:

- **B0 — current V22 normalization:** the schedule returned by the existing Round 5.1 route.
- **B1 — lossless normalization V2:** structured fields take precedence; rawText is a fallback only. Course class suffixes and malformed-but-useful strings are retained, duplicate rows are not silently removed, and missing weekdays are not inferred.
- **B2 — B1 + field evidence validation:** only fills missing period/week fields when one unique OCR/layout candidate matches the same weekday. Existing non-empty fields are never overwritten; conflicts and ambiguous evidence are exported.

B0/B1/B2 share the same model response, avoiding three VLM calls and reducing model-sampling variance. RapidOCR/layout/topology are computed once per sample and reused by B2.

## Test workflow

1. Upload the 30-image Round 5.2 synthetic dataset ZIP.
2. Accept the data-transfer notice and enter the preview access code if configured.
3. Start the run. The browser processes images serially; keep the tab open.
4. Retry failed samples if needed.
5. Download the result ZIP and send it back for offline scoring.

The result ZIP includes original/effective images, OCR, layout, topology, raw VLM output, B0/B1/B2 JSON, diagnostics and a CSV summary. It deliberately excludes ground truth.

## Guardrails

- No change to the production route or Round 5.1 page.
- The V22 model prompt and model call are reused without modification.
- No per-image or course-name-specific rules.
- No silent cross-day move, duplicate removal, or overwrite of non-empty week/period values.
- A generated structured schedule is not counted as an accuracy success; accuracy is scored offline against the held-out answer key.
- The 20-image development subset and 10-image holdout subset must be reported separately.

## Runtime

The OCR endpoint is the existing preview-only Python RapidOCR endpoint. The VLM call is the existing preview-only Node.js V22 endpoint. Images and results remain in browser memory during the run; no server-side file persistence is introduced.


## 后验视觉参考标注（2026-11-29）

原始 Round 5.2 实验包未包含人工 Ground Truth。随后基于 30 张原始合成课表 PNG 图片制作了 233 条 AI 视觉参考标注，并对照 B0/B1/B2 结果进行了后验评估。标注由 ChatGPT 生成，未经过独立人工复核；由于标注发生在模型输出生成后，不能将留出子集称为盲测或独立人工测试集。

标注协议、CSV/JSON、逐样本统计和评估口径见 [annotations/](../annotations/)；完整结论见 [研究报告](../research-report-zh.md)。
