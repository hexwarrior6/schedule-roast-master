# 大学课表截图的 OCR 与结构化理解：方法探索与工程评估

**项目：** Schedule Roast Master  
**报告版本：** 2.0  
**日期：** 2026-11-29  
**研究性质：** 面向产品落地的系统工程研究，不主张提出新的 OCR 模型。

> **核心结论**：课表识别的主要难点不只是文字读取，而是课程记录、星期、节次跨度与周次语义的联合恢复。实验支持采用可靠性门控的 OCR–VLM 混合链路，并在证据冲突时保留未知；但现有参考标注为 AI 后验视觉标注，不能等同于独立人工 Ground Truth。

## 摘要

本文记录 Schedule Roast Master 从课表分析产品出发，对课表截图识别开展的工程探索。系统经历 RapidOCR 基线、OCR 与视觉语言模型协同、OpenCV 几何布局分析、证据可靠性筛选，以及结构化结果无损标准化等阶段。Round 5.2 固定同一份 V22 原始模型输出，对 B0、B1、B2 三种后处理策略进行对照。

本次数据集包含 30 张合成课表图片，按 manifest 划分为 20 张开发样本和 10 张留出样本，共转录 233 条课程记录。基于原图制作的 AI 视觉参考标注显示：B0 的课程事件级 F1 为 97.6%，B1/B2 为 96.6%；B1 的周次文本覆盖率较高，但单双周语义保留弱于 B0。B2 在 231 个证据单元格上产生 62 处冲突、22 条无法唯一匹配记录，却没有改变任何课程记录。结果表明，字段非空率不能代替语义准确率，更多证据也不等于可以自动补全。

**关键词：** OCR；课表识别；表格结构理解；视觉语言模型；证据可靠性；无损标准化

## 1. 问题定义

输入是一张大学课表截图，输出是可计算的课程记录。每条记录至少需要恢复课程名称、星期、节次范围和周次表达；地点、教师、学期说明与表外实践安排则需要与课程正文区分。

课表具有三类结构性难点：

1. **空间结构不固定：** 星期可能按列排列，也可能按行排列；课程块可能跨行、跨列或合并。
2. **课程语义不等于 OCR 文本：** 一个单元格可能包含多门课程、不同周次或不同节次；教师、地点和备注可能混排。
3. **字段之间存在冲突：** 结构化周次可能丢失单双周后缀；“不上”等表达不能直接解释为正常上课周次；缺失星期不能由相邻课程推断。

因此，本研究将任务拆分为文字提取、布局定位、课程语义解析和结构化标准化四个阶段，并采用“证据不足时保留未知”的原则。

## 2. 方法：可靠性门控的 OCR–VLM 流程

<div align="center">
<img src="figures/fig-01-pipeline.svg" alt="图 1. 可靠性门控的 OCR–VLM 课表解析链路" width="92%" />
<p><em>图 1. 可靠性门控的 OCR–VLM 课表解析链路</em></p>
</div>

<p align="center"><strong>表 1. OCR–VLM 课表解析链路的模块职责与约束</strong></p>
<div align="center">
<table align="center" width="100%">
<thead>
<tr>
<th align="left">模块</th>
<th align="left">输入与职责</th>
<th align="left">关键约束</th>
</tr>
</thead>
<tbody>
<tr>
<td align="left">RapidOCR 3.10.0</td>
<td align="left">输出文字、坐标框与识别分数</td>
<td align="left">保留文字位置，不仅输出纯文本</td>
</tr>
<tr>
<td align="left">OpenCV 几何分析</td>
<td align="left">星期轴、节次刻度、边界与拓扑候选</td>
<td align="left">几何候选是辅助证据，不是课程事实</td>
</tr>
<tr>
<td align="left">可靠性门控</td>
<td align="left">检查星期连续性、轴方向、边界质量与候选覆盖率</td>
<td align="left">结构不可靠时不强制映射</td>
</tr>
<tr>
<td align="left">V22 VLM</td>
<td align="left">整图、四个重叠局部图、页底区域与 OCR 上下文</td>
<td align="left">OCR 与几何结果均作为辅助证据</td>
</tr>
<tr>
<td align="left">B1 衍生标准化</td>
<td align="left">整理课程字段、保留原文、记录冲突</td>
<td align="left">不静默去重，不猜测缺失星期</td>
</tr>
<tr>
<td align="left">结构化课表</td>
<td align="left">供逐周统计和评价模块使用</td>
<td align="left">未知字段不参与需要确定值的统计</td>
</tr>
</tbody>
</table>
</div>

结构证据通过质量检查时，V22 才使用局部结构候选；否则回退到整图与原始 OCR 上下文。本次 Round 5.2 批处理使用的视觉模型标识为 `nvidia/nemotron-3.5-super-vl:free`。V23 曾增加最多四个局部 OCR 复核区域，但没有足够证据证明额外复核能带来稳定收益，因此未作为生产必需步骤。

最终生产冻结链路为 RapidOCR + OpenCV + V22 可靠性路由 + 冲突感知的冻结标准化器。实验版 B1 的信息保留原则被采用；生产实现另增加了对单双周和否定周次冲突的保护。B2 的自动字段补全不进入生产路径。

## 3. 数据集与参考标注

<div align="center">
<img src="figures/fig-02-dataset.svg" alt="图 2. Round 5.2 合成数据集构成" width="92%" />
<p><em>图 2. Round 5.2 合成数据集构成</em></p>
</div>

<p align="center"><strong>表 2. Round 5.2 合成数据集构成</strong></p>
<div align="center">
<table align="center" width="100%">
<thead>
<tr>
<th align="center">数据项</th>
<th align="center">数量</th>
</tr>
</thead>
<tbody>
<tr>
<td align="center">合成课表图片</td>
<td align="center">30</td>
</tr>
<tr>
<td align="center">开发子集 D01–D20</td>
<td align="center">20</td>
</tr>
<tr>
<td align="center">留出子集 H01–H10</td>
<td align="center">10</td>
</tr>
<tr>
<td align="center">课程参考记录</td>
<td align="center">233</td>
</tr>
<tr>
<td align="center">开发 / 留出课程记录</td>
<td align="center">157 / 76</td>
</tr>
<tr>
<td align="center">标准布局 / 转置布局</td>
<td align="center">25 / 5</td>
</tr>
</tbody>
</table>
</div>

所有图片均为合成数据，不包含真实课表图片。实验结果包与数据集包中的 30 张原图逐一校验一致，manifest SHA-256 校验通过 30/30。

### 3.1 参考标注协议

原始实验包没有人工标注答案。为开展后验分析，本次由 ChatGPT 根据原始 PNG 图片逐张转录，形成 233 条参考记录。星期从表格轴读取；节次以课程正文显式写出的节次为准；周次保留原始表达。含“不上”等例外标记的记录不转换成正向周次集合；图片没有明确周次时不推断默认 1–16 周。

**标注性质必须明确：** 该数据是 AI 生成的视觉参考标注，尚未由独立人工标注员复核。标注在模型输出生成后完成，虽然标签依据原始图片制作，但 H01–H10 不能被宣称为盲测或前瞻性独立测试集。本文中的指标属于后验工程评估，不是正式 benchmark 结果。

标注 CSV、JSON、协议和逐样本统计位于 [annotations/](annotations/)。

## 4. 实验设置与评估口径

Round 5.2 每张图片只执行一次 V22 识别，随后将同一份原始模型输出分别送入三种策略，避免策略之间因重复调用 VLM 产生采样差异。

<p align="center"><strong>表 3. 对照实验中的后处理策略</strong></p>
<div align="center">
<table align="center" width="100%">
<thead>
<tr>
<th align="center">策略</th>
<th align="left">定义</th>
</tr>
</thead>
<tbody>
<tr>
<td align="center">B0</td>
<td align="left">当前 V22 标准化基线</td>
</tr>
<tr>
<td align="center">B1</td>
<td align="left">无损标准化 V2：保留原始文本、课程后缀与重复记录；缺失字段只从明确原文回填</td>
</tr>
<tr>
<td align="center">B2</td>
<td align="left">B1 + 同星期 OCR 单元格证据校验；仅在唯一匹配时尝试补全字段</td>
</tr>
</tbody>
</table>
</div>

**课程事件匹配**要求课程名称、星期、节次起止全部一致；课程名比较先做 Unicode NFKC 和有限格式归一化。该指标不包含周次。周次另行比较正向周次集合、例外标记和未注明状态，避免把课程识别与周次解析混为一谈。

## 5. 实验结果

### 5.1 课程事件级匹配

<div align="center">
<img src="figures/fig-03-event-f1.svg" alt="图 3. 课程事件级匹配 F1" width="92%" />
<p><em>图 3. 课程事件级匹配 F1</em></p>
</div>

<p align="center"><strong>表 4. 课程事件级匹配结果</strong></p>
<div align="center">
<table align="center" width="100%">
<thead>
<tr>
<th align="center">策略</th>
<th align="center">TP / 预测 / 参考</th>
<th align="center">Precision</th>
<th align="center">Recall</th>
<th align="center">F1</th>
</tr>
</thead>
<tbody>
<tr>
<td align="center">B0</td>
<td align="center">227 / 232 / 233</td>
<td align="center">97.8%</td>
<td align="center">97.4%</td>
<td align="center">**97.6%**</td>
</tr>
<tr>
<td align="center">B1</td>
<td align="center">225 / 233 / 233</td>
<td align="center">96.6%</td>
<td align="center">96.6%</td>
<td align="center">96.6%</td>
</tr>
<tr>
<td align="center">B2</td>
<td align="center">225 / 233 / 233</td>
<td align="center">96.6%</td>
<td align="center">96.6%</td>
<td align="center">96.6%</td>
</tr>
</tbody>
</table>
</div>

B1/B2 的归一化课程名称匹配为 233/233，星期字段为 231/233，节次字段为 227/233。B1 输出课程记录数与参考记录数相同，但仍有 2 条星期错误和 6 条节次跨度错误。B0 少输出 1 条记录，但在严格事件匹配下略高于 B1。

开发子集上，B1 F1 为 98.7%；留出子集为 92.1%。该差异应结合留出子集中转置布局比例解释，不能据此推断真实部署性能。

### 5.2 周次：覆盖率与语义正确性

<div align="center">
<img src="figures/fig-04-week-quality.svg" alt="图 4. 周次字段覆盖率与语义一致率" width="92%" />
<p><em>图 4. 周次字段覆盖率与语义一致率</em></p>
</div>

B1 有 218/233 条记录的周次字段非空（93.6%），B0 为 186/232（80.2%）。但 B1 对 19 条原图未明确注明周次的记录中，有 4 条填入了周次值，因此非空比例不能作为准确率。

在课程事件匹配成功的记录中，周次语义完全一致率为 B0 188/227（82.8%）、B1 189/225（84.0%）。更细的单双周结果揭示了 B1 的局限：

<p align="center"><strong>表 5. 周次语义一致性结果</strong></p>
<div align="center">
<table align="center" width="100%">
<thead>
<tr>
<th align="center">子指标</th>
<th align="center">B0</th>
<th align="center">B1 / B2</th>
</tr>
</thead>
<tbody>
<tr>
<td align="center">单双周标记一致</td>
<td align="center">71/76（93.4%）</td>
<td align="center">52/76（68.4%）</td>
</tr>
<tr>
<td align="center">“不上”等例外标记一致</td>
<td align="center">0/16</td>
<td align="center">7/15</td>
</tr>
<tr>
<td align="center">未注明周次时保持未知</td>
<td align="center">15/19</td>
<td align="center">15/19</td>
</tr>
</tbody>
</table>
</div>

B1 提高了周次字段覆盖，但结构化周次字段有时丢失“单周 / 双周”语义。该发现直接支持生产冻结版增加冲突保护：当结构化周次与原始课程文本不一致时，不强行选择结构化数字范围，而是将周次集合置为未知并保留可核对原文。

### 5.3 布局变化的影响

<div align="center">
<img src="figures/fig-05-layout-gap.svg" alt="图 5. 不同布局下的课程事件级 F1" width="92%" />
<p><em>图 5. 不同布局下的课程事件级 F1</em></p>
</div>

转置布局只出现在 5 张留出图片中，共 39 条课程记录。B1 在标准布局上的 F1 为 99.0%，在转置布局上为 84.6%；B0 对应为 98.7% 和 92.3%。B1 的 6 条节次跨度错误全部出现在转置布局样本中，另有 2 条星期错误发生在其他样本。

该结果说明：模型能识别课程名称，并不代表它能正确恢复课程在跨行 / 跨列布局中的节次跨度。节次轴方向和课程正文必须分别核对。

### 5.4 B2 的证据补全收益

<div align="center">
<img src="figures/fig-06-b2-diagnostics.svg" alt="图 6. B2 字段证据校验诊断" width="92%" />
<p><em>图 6. B2 字段证据校验诊断</em></p>
</div>

B2 使用 231 个证据单元格，累计产生 62 处字段冲突和 22 条无法唯一匹配的证据关联，但成功结构变更为 0。B1 与 B2 的课程数组在 30/30 张图片上完全一致。

因此，B2 没有证明自动补全能带来额外收益。对于一个单元格中包含多门课程、同名课程重复出现或空间证据不足的情况，保留冲突比强行分配字段更可靠。

### 5.5 运行成本观察

<div align="center">
<img src="figures/fig-07-performance.svg" alt="图 7. 单次处理耗时摘要" width="92%" />
<p><em>图 7. 单次处理耗时摘要</em></p>
</div>

30 张图片各执行一次 VLM 调用，共计 337,164 输入 Token 和 32,788 输出 Token。RapidOCR 耗时中位数为 4.66 s（均值 4.68 s）；VLM 调用耗时中位数为 9.32 s（均值 11.08 s）。OCR 计时来自 warm 运行记录，VLM 耗时受网络和供应商服务波动影响，不构成 SLA 或冷启动性能保证。

## 6. 讨论与工程决策

本轮实验没有证明 B1 在所有指标上优于 B0。B1 的主要价值是记录完整、原文保留和诊断可追溯；其周次结构化字段仍可能丢失单双周信息。生产冻结版因此采用 B1 的信息保留原则，但额外加入冲突感知的周次保护，而不是原样照搬实验版 B1。

B2 则说明，证据数量增加不必然带来可用的字段修复。只有在课程记录与证据单元格之间存在唯一、明确的关联时，才适合自动补全；否则应保留未知并提示核对。

本研究采用的分层路线与文档理解研究中的常见问题分解相一致：Donut 讨论了 OCR 误差向后续理解流程传播的问题；LayoutLMv3 将文本与图像联合建模；PubTables-1M 则强调表格结构标注的完整性、一致性和规范化。这些工作提供方法背景，不是本项目的直接对照基线。

## 7. 结论与局限

本项目形成了一套可复现、可审计的课表识别工程链路：RapidOCR 提供文本和坐标，OpenCV 提供布局与几何候选，V22 按证据可靠性决定是否使用结构辅助，冻结标准化器负责保留原文并处理冲突。B2 自动字段补全没有显示出足够收益，不进入生产路径。

结论边界如下：

- 数据集只有 30 张合成课表，不能代表真实学校课表的总体分布。
- 参考标注由 AI 后验制作，未经过独立人工复核。
- 留出子集不是盲测，指标仅用于本批次的工程分析。
- 课程事件级 F1 不包含周次；周次语义另行评估。
- 本研究没有训练新模型，也没有声称提出新的 OCR 算法。

因此，本文的成果是一套经过小规模合成样本分析的工程方案，而不是通用课表 OCR benchmark。若未来需要正式准确率结论，应建立独立人工标注集、固定测试集，并进行双人标注与争议仲裁。

## 参考文献

1. Smock, B., Pesala, R., & Abraham, R. (2022). *PubTables-1M: Towards Comprehensive Table Extraction From Unstructured Documents*. CVPR 2022. [Paper](https://openaccess.thecvf.com/content/CVPR2022/html/Smock_PubTables-1M_Towards_Comprehensive_Table_Extraction_From_Unstructured_Documents_CVPR_2022_paper.html).
2. Kim, G. et al. (2022). *OCR-Free Document Understanding Transformer*. ECCV 2022. [Paper](https://www.ecva.net/papers/eccv_2022/papers_ECCV/html/8042_ECCV_2022_paper.php).
3. Huang, Y. et al. (2022). *LayoutLMv3: Pre-training for Document AI with Unified Text and Image Masking*. ACM Multimedia 2022. [Paper](https://doi.org/10.1145/3503161.3548112).

## 研究材料

- [分轮实验记录](experiments/)
- [Round 5.2 参考标注 CSV](annotations/round52-reference-annotations.csv)
- [完整参考标注 JSON](annotations/round52-reference-annotations.json)
- [标注协议与限制](annotations/annotation-protocol.md)
- [评估指标 JSON](annotations/evaluation-summary.json)
- [逐样本统计](annotations/sample-summary.csv)
