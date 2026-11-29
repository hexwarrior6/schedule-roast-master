# OCR 研究文档

本目录集中保存课表识别研究的冻结方案、中文研究报告和分轮实验记录。实验记录保留各轮当时的设计与结论；并非所有实验分支都进入了生产流程。

## 当前生产冻结方案

- **OCR 引擎：** RapidOCR 3.10.0 + ONNX Runtime CPU。
- **布局证据：** OpenCV 星期轴、节次刻度与单元格几何分析。
- **视觉识别：** Round 5.1 V22 可靠性路由；结构证据不足时回退整图上下文。
- **标准化：** B1 衍生的无损策略，并增加单双周与否定周次冲突保护。
- **非生产必需项：** B2 自动字段补全、V23 局部 OCR 复核。

## 文档入口

- [中文 OCR 研究报告](research-report-zh.md)：研究背景、技术路线、实验设置、Round 5.2 结果、限制与结论。
- [分轮实验记录](experiments/)：保留各轮实验的具体方法、测试流程和边界条件。

## 分轮实验记录

| 阶段 | 主题 | 文档 |
| --- | --- | --- |
| 初始实验 | RapidOCR、OpenCV 网格定位与批量识别基线 | [initial-experiment.md](experiments/initial-experiment.md) |
| Round 2 | OCR 证据提取、候选融合与离线策略选择 | [round-2.md](experiments/round-2.md) |
| Round 3 | 语义理解与字段级证据融合 | [round-3.md](experiments/round-3.md) |
| Round 4 | 布局感知的文档理解与结构候选 | [round-4.md](experiments/round-4.md) |
| Round 4.1 | 信息保留、结构与布局联合分析 | [round-4-1.md](experiments/round-4-1.md) |
| Round 5 | 表格拓扑与学习式结构识别探索 | [round-5.md](experiments/round-5.md) |
| Round 5.1 | 证据可靠性、V22/V23 路由与局部复核 | [round-5-1.md](experiments/round-5-1.md) |
| Round 5.2 | 固定 V22 输出下的 B0/B1/B2 无损后处理比较 | [round-5-2.md](experiments/round-5-2.md) |

## 核心实现位置

- `api/ocr.py`、`ocr_engine/`：Python OCR、布局和几何拓扑预处理。
- `lib/recognition/frozen-v22.ts`：生产冻结的 V22 识别入口。
- `lib/recognition/frozen-normalizer.ts`：生产冻结的冲突感知标准化。
- `lib/recognition/frozen-normalizer.test.ts`：生产标准化回归测试。
- `lib/recognition/round51.ts`：V22/V23 可靠性评估（生产冻结流程使用 V22）。\n- `research/recognition-lab/algorithms/`：Round 5 与 Round 5.2 的非生产实验算法。\n- `research/recognition-lab/`：历史实验页面和 API 源码，已从正式 Next.js 路由中移出。
