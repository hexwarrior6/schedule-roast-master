# 课表毒舌评价师 · Schedule Roast Master

上传一张大学课表截图，结合传统 OCR、表格几何结构分析与视觉语言模型识别课程，生成八维锐评与学期生存报告。

**识别方案研究记录：** [图表化中文研究报告](docs/ocr/research-report-zh.md) · [实验记录与冻结方案](docs/ocr/README.md) · [Round 5.2 参考标注集](docs/ocr/annotations/round52-reference-annotations.csv)

## 功能

- 单张图片上传、拖拽、预览与大图压缩（JPG / PNG / WebP）
- OCR + 视觉模型协同识别：RapidOCR 提取文字，OpenCV 提供表格单元格几何证据，VLM 结合原图、四个重叠局部放大图及页底区域完成语义解析；OCR 不可用时回退到原图识别
- 确定性规则趣味评分与事实摘要；AI 仅生成称号与比喻式点评，过滤明显的事实性断言；标签及建议由程序生成
- 标准化 version=1 课表 JSON：课程名、星期、明确钟表时间、起止节次、周次原文与解析后的周次集合、学期总周数、覆盖范围、未指定日期的实践安排；冲突字段不猜测、不静默覆盖，保留必要原文；支持前端导出，不持久化
- 本地解析周次（区间、列表、单双周），逐周计算已知排课记录、占用节次并集、连续节次、空节、潜在冲突；未知范围不猜测，不将部分统计冒充完整课表
- 查看识别课程表，导出 PNG 分享海报；不调用 API 的示例报告
- 响应式、移动端优先，无账号、数据库或持久化文件存储

## 本地运行

Node.js 22 LTS 推荐。安装 pnpm 10 后运行：

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

访问 http://localhost:3000。即使没有 API 配置，也可以体验示例报告。`pnpm dev` 仅启动 Next.js；要在本地运行 Python OCR 函数，请使用 Vercel 本地开发环境并安装 `pyproject.toml` 中的 Python 依赖。

Python OCR 回归检查可在安装项目 Python 依赖后执行：

```bash
uv sync --no-dev
uv run python -m ocr_engine.smoke_test
uv run python -m ocr_engine.layout_test
uv run python -m ocr_engine.topology_test
```

在 .env.local 中配置：

```dotenv
AI_BASE_URL=https://api.example.com/v1
AI_API_KEY=your-key
AI_MODEL=your-vision-model
ANALYSIS_ACCESS_CODE=
```

也可以使用 OpenRouter 免费双模型：

```dotenv
AI_VISION_BASE_URL=https://openrouter.ai/api/v1
AI_REVIEW_BASE_URL=https://openrouter.ai/api/v1
AI_VISION_MODEL=nvidia/nemotron-3.5-super-vl:free
AI_REVIEW_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
OPENROUTER_API_KEY=your-openrouter-key
```

阶段模型优先于 AI_MODEL，阶段端点优先于 AI_BASE_URL。阶段专用 AI_VISION_API_KEY / AI_REVIEW_API_KEY 优先；OpenRouter 可共享 OPENROUTER_API_KEY。仅当端点与共享端点相同时，才允许回退到 AI_API_KEY，避免把其他供应商的密钥发送给新端点。视觉模型需支持 OpenAI 兼容 Chat Completions 与 image_url data URL，评价模型只需支持文本。OpenRouter 使用 max_tokens，直接调用 OpenAI GPT-5 使用 max_completion_tokens。OpenRouter NVIDIA Nemotron 默认关闭思考并请求 JSON 对象；实际模型兼容性需实测。密钥只在服务端读取。ANALYSIS_ACCESS_CODE 是可选的共享测试访问码，不是完整用户系统。

## 检查

```bash
pnpm typecheck
pnpm test
pnpm build
```

当前仓库尚未提交 pnpm 锁文件；依赖锁定可在单独的依赖治理变更中完成。

## Vercel 部署

导入 GitHub 仓库，选择 Next.js 框架，设置上述环境变量，再部署。生产识别包含两个服务阶段：`api/ocr.py` 使用 Python + RapidOCR / ONNX Runtime（最大 60 秒），`/api/analyze` 使用 Node.js（最大 120 秒）。浏览器先调用 OCR，再把 OCR 文字、布局和几何拓扑作为辅助证据提交给 V22 可靠性路由；只有结构证据通过检查时才使用局部结构候选，否则回退到整图上下文。OCR 失败时仍可由视觉模型直接读图，并在报告中提示。单张图片上限为 3 MiB，浏览器先压缩大图，服务器再检查大小与文件签名。识别后可再调用一次文本评价模型。局部放大提高可读性，但不能恢复原图缺失细节，且会增加图片 token 消耗。

**公开上线前**：配置 Vercel Firewall 或其他网关的跨实例限流、供应商额度和消费上限。代码内的单实例限流不是生产级分布式限流。测试部署建议设置 ANALYSIS_ACCESS_CODE。实际部署平台的执行时长及模型兼容性需验证。

图片会在 Vercel Python 函数中进行 OCR，并发送给配置的视觉模型服务商进行识别；本站代码不持久化保存图片或报告。课程原文只保留课程名、节次和周次片段，不保留教师、教室等无关字段；服务商的数据处理与保留政策另计。用户应先遮挡姓名、学号等敏感信息。模型识别可能遗漏课程或误读周次，统计仅针对可见课程块，幸福度分数属于娱乐性质估计。

## 技术栈

Next.js App Router · TypeScript · React · Tailwind CSS · Lucide · Python · RapidOCR · ONNX Runtime · OpenCV · OpenAI SDK · Zod · html-to-image · Vitest

## 目录结构

- `app/`：仅保留正式 Next.js 产品页面与 `/api/analyze`。
- `api/`：Vercel Python Function 入口（`api/ocr.py`）。
- `ocr_engine/`：生产 OCR、OpenCV 布局与几何拓扑实现，以及 Python 回归测试。
- `components/`：上传、分析和报告界面。
- `lib/`：生产识别链路、共享数据结构、标准化、统计及测试。
- `research/recognition-lab/`：历史实验页面、API、算法和实验测试源码；不作为正式 Next.js 路由。
- `docs/ocr/`：中文研究报告、冻结方案说明与分轮实验记录。
- `.github/workflows/`：TypeScript、Next.js 与 Python OCR 自动化检查。

历史 Vue/Vite 版本与原始 Prompt 保留在 Git 历史中。本次仅保留图片导入，不实现 WakeUp、PDF、ICS、账号或课表管理。

### 规则评分说明

各维度使用可复现的娱乐性规则：周次不连续比例、9 点前开始比例、单日记录密度、最长已知连续节次、不同课程名称和排课记录数量、明确有课周的记录数波动、已知周末排课比例。未知维度为 null；至少三个有效维度才计算总分（有效维度平均值）。部分数据的分数只是已知排课的近似，不代表真实压力。实践安排按明确周次单独标记，不虚构星期或节次。AI 文案仍可能存在未被关键词过滤发现的语义错误。

### 识别原文与质量保护

生产识别冻结为 V22：RapidOCR 文字与坐标、OpenCV 布局和几何单元格拓扑先经过可靠性筛选，再与整图、四个重叠局部图及页底图一起交给 VLM。结构证据不足时回退到整图与 OCR 上下文，不强制映射星期或节次。后处理采用 B1 衍生的无损标准化，不启用 B2 自动证据补全。标准化采用冲突感知的无损策略：原始周次表达与结构化周次发生单双周或否定词冲突时，将周次置为未知并提示核对；不能安全解析的字段不猜测；同名或重复记录不因文本相似而静默删除。rawText 只保留课程名、节次和周次片段，不保存教师与教室信息。字段可解析率只衡量字段是否能被解析，不代表图片识别准确率。

### 星期与单元格定位

星期必须来自图片中实际可见的标题或明确的源字段；几何结构仅作为定位证据，不能凭相邻日期或相同课程推断星期。表格中不同周次、不同节次的课程分别保留。未指定星期的实践安排放入 unscheduled，不挪入任意一天。OCR 或几何证据不完整时回退到原图理解，并降低可信度、提示人工核对。规则不使用学校、专业、特定课程名称或预设课程数量。

