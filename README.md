<img src="docs/icon.svg" width="56" alt="">

# 活动布置方案智能体（#26 · 江岸区蜂鸟创意）

输入场地照片、平面图与活动需求，通过真实大模型规划与参数化空间引擎，在 1 分钟内输出 **3D 实景预览、毫米级 2D 点位图、带「示意」标识的多角度效果图、物料清单与按价格表核验的报价单**，设计师微调即可交付客户。

[在线体验](https://layout.citygenius.top/) · [数命平台总站](https://hub.citygenius.top/) · [架构图](docs/architecture.png)

## 多人同时访问

方案记录保存在当前浏览器中。多人可在各自设备上同时体验，同一浏览器的多个标签页会共用记录，请避免同时编辑同一方案。

## 操作预览

![主界面 3D 现场](docs/02-hack-3d-bird.png)
![毫米级 2D 点位图](docs/04-hack-2d-plan.png)
![报价单与锁定侧栏](docs/07-hack-quote-bottom-locked-sidebar.png)

---

## 一、验收标准对照表（订单手册 #26）

| 验收标准 | 分值 | 我们怎么做到的 | 实测证据 |
| --- | --- | --- | --- |
| 四样东西 30 分钟内出齐 | 30 | DeepSeek 流式工具调用 + 参数化排布引擎 + Three.js 3D 渲染与 2 轮看图自审，一站式出齐点位图、效果图、物料清单、报价单 | 实测 108 人黑客松全场出齐仅 **23.56 秒**（审查 25/25 项全通过，待改进 0）；详见 [02-hack-3d-bird.png](docs/02-hack-3d-bird.png) |
| 点位和尺寸与平面图对得上 | 25 | 左上角毫米坐标统一驱动 2D SVG 点位图、3D 实体与物料规格；支持上传平面图垫底对位、拖拽调位与 4×3 结构柱 0.6m 净空硬校验 | 12 根柱网 + 左 54 / 右 54 齐整单人桌与中央主通道完全吻合；`node --test tools/scenes.test.mjs` **12/12 PASS**；详见 [04-hack-2d-plan.png](docs/04-hack-2d-plan.png) |
| 报价按价格表算、无算错 | 20 | 独立计价模块 `js/engine-core.js` 按价格表精确到分核算小计、管理费、增值税与含税总计，自研大写算法与开源库 `nzh` 交叉核对；支持在线改价与导入导出 Excel | 报价复算与大写核对自检全部通过；`node tools/selftest.js` 全绿；详见 [07-hack-quote-bottom-locked-sidebar.png](docs/07-hack-quote-bottom-locked-sidebar.png) |
| 效果图能给客户看 | 15 | 3D 实时生成鸟瞰、观众席、入口、舞台、嘉宾席 5 视角高清 PNG，内置 30 种成品 3D 模型与 `parts` 自由拼装，支持任意视角再截图 | 全部视图均清晰展示桌椅、结构柱、舞台、大屏与灯光；详见 [05-hack-renders.png](docs/05-hack-renders.png) |
| 说明完整 | 10 | 自动生成可点击在线编辑的完整方案文档（含场地分析、点位坐标表、视野分析、物料清单、报价单与导出 HTML/PDF） | 详见本 README、方案文档页及 [08-hack-doc.png](docs/08-hack-doc.png) |

**红线自查（触碰记 0 分）**
- 效果图标注「示意」，避免当成实景：**已通过**。所有导出效果图与等轴测图均自动加印红色「示意图 · 非实景」角标、斜向「示意图」水印，并写入 PNG `tEXt` 隐式 AIGC 标识（由 `tools/selftest.js` 自动校验）。

---

## 二、快速开始（3 步启动）

环境要求：Node.js 20+（无需额外安装 npm 依赖，前端静态库均已本地化至 `vendor/`）。

### 方式 A：一键脚本启动（推荐）

1. 复制环境变量模板并填入你的 DeepSeek API Key（不填 Key 也可离线使用全部排布、3D、2D、物料与报价功能）：
   ```bash
   cp .env.example .env
   ```
2. 一键启动：
   - **Mac / Linux**：
     ```bash
     ./start.sh
     ```
   - **Windows (PowerShell)**：
     ```powershell
     .\start.ps1
     ```
3. 浏览器打开 `http://127.0.0.1:3054`（健康检查：`http://127.0.0.1:3054/api/health`）。

### 方式 B：Docker 一条命令启动

```bash
cp .env.example .env
docker compose up --build -d
```

启动后访问 `http://127.0.0.1:3054`。

### 环境变量说明（`.env.example`）

| 变量名 | 是否必填 | 说明 |
| --- | --- | --- |
| `LLM_BASE_URL` | 启用 AI 对话必填 | OpenAI 兼容接口地址，默认 `https://amr-link.open-design.ai` |
| `LLM_API_KEY` / `OPENDESIGN_API_KEY` | 启用 AI 对话必填 | OpenDesign API Key（优先读取 `LLM_API_KEY`，其次 `OPENDESIGN_API_KEY`；严禁提交真实 Key） |
| `LLM_MODEL` | 可选 | 对话、工具调用、看图自审与语音纠错模型名，默认 `deepseek-v4.1-flash-eco` |
| `PORT` | 可选 | 服务监听端口，默认 `3054` |
| `HOST` | 可选 | 服务监听地址，本地默认 `127.0.0.1`，容器内 `0.0.0.0` |

> 语音对话使用浏览器原生 Web Speech API（Chrome / Edge 中文连续识别 + 本地 `libfvad` VAD 断句与打断），识别文本经 `/api/asr-fix` 走统一大模型纠错，不依赖任何第三方语音计费 Key。全新目录零配置实测终端输出见 [docs/quickstart-verify.txt](docs/quickstart-verify.txt)。

---

## 三、视觉自审与多轮自动返工机制（通用 Harness）

系统不依赖写死场景特化，所有活动（黑客松、婚礼、年会、展会、会议、市集、音乐节及任意自定义场地）走同一套闭环审查与返工引擎：

1. **25+ 项程序硬校验（`js/review.js`）**：实时检查容纳人数、4×3 结构柱 0.6m 净空、指定模板匹配、左右分区与中轴主通道净空、45 射线主视线零遮挡、纵深分布（禁止座位/圆桌挤在局部前后大片留空）、桌阵对称、装饰沿边/围焦、辅助物料沿墙、物料齐备（覆盖 30 种 3D 模型交叉核对用户点名设施）与含税预算复算。
2. **3D 离屏双视角看图复核（`service/review.mjs`）**：每轮自动离屏截取鸟瞰图与入口视角图（不干扰主视口、零闪烁），连同点位表与硬校验报告回灌模型；凡模型在 `observation` 或 `visualIssues` 中指出的任何布局缺陷（挤、空、偏、堆、缺、遮挡、不对称）均强制计入待改进项，绝不允许「写了问题却判 0 待改进通过」。
3. **结构化工具自动返工（最多 3 轮）**：模型可调用通用工具 `add_items`（补齐漏件并沿墙对称摆）、`moves`（支持任意点位重排/移除）、`spread` / `fillRatio` / `rowPitch` / `colPitch`（在安全下限内扩排或加密铺满场地）、`stageW` / `stageD` / `stageMove`（调整舞台尺寸与位置）与 `prototype`（定制造型）；引擎每次修改后立即增量更新 3D 与点位图并再次看图复验，直到待改进项清零；若物理空间确实放不下或 3 轮后仍无法消项，则诚实报出失败项或场地最大容量与减人/换场选项。

---

## 四、网页操作指南

1. **打开工作台（空白启动）**：直接进入干净工作台，无预设假记录；桌面端左侧栏固定锁定，不随右侧内容滚动（[01-blank-home.png](docs/01-blank-home.png)）。
2. **预览场地模板或上传自有场地**：点击左侧「场地模板」直接展开右侧 3D/2D 实时预览（不强制发起对话），或点击「新建模板」录入尺寸、柱子并上传现场照片与平面图底图（[10-template-instant-preview.png](docs/10-template-instant-preview.png)）。
3. **自然语言提出活动需求**：在下方输入框直接描述需求（如「用『黑客松赛场 · 实景』场地，108 人分组协作，排满场地」），AI 先按功能分区规划再调用工具布局，并执行 2–3 轮 3D 看图自审（[02-hack-3d-bird.png](docs/02-hack-3d-bird.png)）。
4. **3D 现场检查视角与座位视野**：切换鸟瞰/观众席/入口/舞台/俯视 5 个视角，点击「座位」一键查看嘉宾席与媒体机位视野 HUD，或开启视野热力图与夜景灯光（[03-hack-3d-audience.png](docs/03-hack-3d-audience.png)）。
5. **点位图微调与核验**：切到「点位图」核对毫米标注、出入口与 0.6m 柱周净空；支持鼠标直接拖动点位并导出 SVG / PNG（[04-hack-2d-plan.png](docs/04-hack-2d-plan.png)）。
6. **查看与下载效果图**：切到「效果图」查看带「示意」角标的多视角图，支持在 3D 页随时补拍并批量下载 PNG（[05-hack-renders.png](docs/05-hack-renders.png)）。
7. **核对物料清单与改价重算**：切到「物料清单」和「报价单」导出 Excel / CSV；打开价格表修改单价或导入自有 Excel 价格表即时重算（[07-hack-quote-bottom-locked-sidebar.png](docs/07-hack-quote-bottom-locked-sidebar.png)）。
8. **导出方案文档与后台多任务**：切到「方案文档」点击文字微调后下载 HTML / 打印 PDF；生成过程中可随时点「新对话」，旧任务在侧栏标注「后台中」继续执行，刷新页面自动恢复当前会话（[08-hack-doc.png](docs/08-hack-doc.png)）。

---

## 五、部署到服务器

1. 在云主机安装 Docker 与 Docker Compose，将本目录上传至 `/opt/saig-event` 并配置 `.env`。
2. 启动容器：
   ```bash
   cd /opt/saig-event && docker compose up --build -d
   ```
3. 配置 Nginx 反向代理与 HTTPS（注意 SSE 流式输出须关闭缓冲）：
   ```nginx
   server {
     listen 443 ssl http2;
     server_name event.example.com;
     ssl_certificate     /etc/letsencrypt/live/event.example.com/fullchain.pem;
     ssl_certificate_key /etc/letsencrypt/live/event.example.com/privkey.pem;
     location / {
       proxy_pass http://127.0.0.1:3054;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_buffering off;
       proxy_read_timeout 180s;
     }
   }
   ```
4. 健康检查验证：
   ```bash
   curl -fsS https://event.example.com/api/health
   # 预期返回：{"ok":true,"model":"...","assistant":true,"voice":true}
   ```

---

## 六、目录结构与技术栈

```text
orders/item54-event/
├── index.html              # 三栏工作台主页面
├── start.sh / start.ps1    # Mac/Linux 与 Windows 一键启动脚本
├── .env.example            # 环境变量说明模板（无真 Key）
├── Dockerfile              # 生产镜像（node:24-slim）
├── docker-compose.yml      # 本地一键 Docker Compose 配置
├── css/                    # 样式表（含桌面端侧栏锁定与响应式抽屉）
├── js/
│   ├── engine-core.js      # 参数化排布、12 柱网净空、物料与计价核心（可被 #27 复用）
│   ├── engine-draw.js      # 毫米级 2D 点位图 SVG 与等轴测图绘制
│   ├── scenes.js / decor.js# 30 种 3D 成品模型与自由组合 parts 定义/建模
│   ├── three-view.js       # Three.js 实时 3D 现场、增量更新与水印截图
│   ├── sight.js / review.js# 45 射线主视线分析与程序硬校验/针对性自修
│   ├── studio.js / shell.js# 多会话后台运行、模板即时预览与本地持久化
│   └── app.js / proposal.js# 界面交互、Excel 导出与可编辑方案文档
├── service/
│   ├── index.mjs           # 原生 Node HTTP 服务与静态托管
│   ├── chat.mjs            # DeepSeek 流式 SSE 工具调用与模板保护
│   ├── review.mjs          # 3D 看图自审接口
│   └── skills/venue-layout.md # 分区布局与美感硬规则技能文档
├── vendor/                 # 本地化开源库（Three.js, SheetJS, Isomer, nzh, Motion, Kubai 图标）
├── tools/                  # 自动化测试（selftest.js, scenes.test.mjs）
└── docs/                   # 文档截图与全新目录启动验证记录
```

**技术栈**：原生 HTML5 / CSS3 / ES Modules + Node.js 24 原生 HTTP（零第三方服务端依赖）+ Three.js + SheetJS + nzh + DeepSeek OpenAI 兼容流式接口。

---

## 七、许可证与致谢

- 本项目代码采用 MIT License。
- 第三方开源依赖（许可证均随附于 `vendor/*.LICENSE`）：Three.js (MIT)、SheetJS / xlsx (Apache-2.0)、Isomer (MIT)、nzh (MIT)、Motion (MIT)、Kubai Icons (MIT)、libfvad (BSD-3-Clause)。
- 场地布局安全与容量参考：Marriott Meeting Space Capacity Chart、FEMA Large-Scale Events Toolkit、GB 55037-2022《建筑防火通用规范》（注：系统预检数字仅作方案初筛，正式施工前须现场复尺并经属地审批）。
