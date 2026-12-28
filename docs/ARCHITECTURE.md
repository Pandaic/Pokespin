# Pokespin 项目架构与多 Agent 协作规范

> 本文件由主力统筹维护。所有外部代码 Agent 与美术 Agent 在执行任务卡时请**只读遵循**本规范，不要擅自改动公共接口签名或目录职责。

---

## 1. 目录职责划分

```text
c:\AI work\AI code_slot bound transplant\
├── index.html                   # 入口 HTML（已预设 iPad 视口、安全区与防缩放）
├── package.json                 # npm 脚本：dev / build / preview / typecheck / test
├── tsconfig.json                # 严格 TypeScript 配置（strict + noUnused*）
├── vite.config.ts               # Vite + Vitest 配置
├── public/
│   └── assets/
│       ├── manifest.json        # 资源唯一注册表（路径、尺寸、锚点、朝向、状态）
│       ├── style_ref/           # 美术风格锚点图（style_bible_v1.png）
│       ├── units/               # 我方兵种 PNG（256x256，朝右）
│       ├── enemies/             # 敌方 PNG（普通 256x256 / Boss 384x384，朝左）
│       ├── symbols/             # 老虎机符号 PNG（128x128）
│       ├── ui/                  # UI 贴图 PNG
│       └── backgrounds/         # 战场背景 PNG（1920x1080）
├── src/
│   ├── core/types.ts            # 权威类型契约（纯 TS，禁止 DOM/Canvas 依赖）
│   ├── data/                    # 数值与配置表（C01：兵种/敌人/波次/老虎机权重）
│   ├── engine/                  # 纯确定性游戏逻辑（C02 老虎机 / C04 战斗与吞噬仿真）
│   ├── render/                  # 渲染与资源热加载（C03 资源加载器与卡通占位图）
│   ├── input/                   # 统一输入抽象（鼠标/触屏 → InputAction）
│   ├── ui/                      # 交互面板、老虎机界面、吞噬弹窗
│   └── main.ts                  # 启动入口与 1280×720 逻辑分辨率缩放适配
└── docs/
    ├── GAME_DESIGN.md           # 玩法设计文档
    ├── ARCHITECTURE.md          # 本文档：架构与协作铁律
    ├── ART_SPEC.md              # 2D 手绘卡通美术规范与提示词模板
    ├── PROJECT_PLAN.md          # 总进度看板 + 交接日志
    └── tasks/                   # 可直接派发给各 Agent 的独立任务卡
```

---

## 2. 分层依赖铁律

依赖方向必须单向流动，严禁反向引用：

```text
core/types.ts  ←  data/  ←  engine/  ←  main.ts
                   ↑           ↑
                render/     input/  &  ui/
```

- `src/core/` 与 `src/engine/`：**严禁**出现 `window`、`document`、`HTMLCanvasElement`、`Image`、`localStorage` 或 `Math.random()`（随机一律通过 `prng.ts` 传入确定性 RNG）。这样所有核心逻辑都可以被 Vitest 秒级单元测试，也能无痛迁移到任何平台。
- `src/render/`：禁止写业务数值逻辑，只负责读取 `manifest.json` 并在正式图就绪前用卡通风格占位图兜底。

---

## 3. 面向未来迁 iPad 的 3 条预设铁律

1. **交互不依赖右键与键盘**：所有核心操作（查看兵种详情、选中吞噬祭品/目标、点击开转、开始波次、暂停）都必须通过 `InputAction`（`tap` / `long_press` / `drag_*` / 明确按钮）完成，电脑鼠标左键与 iPad 手指体验保持一致。
2. **逻辑分辨率自适应**：统一采用 **1280×720** 逻辑坐标系 + `devicePixelRatio` 高清缩放，同时兼容 PC 16:9 窗口和 iPad 4:3 / 3:2 屏幕，外层留白已处理 `env(safe-area-inset-*)`。
3. **纯静态构建（PWA 就绪）**：`vite.config.ts` 使用相对路径 `base: "./"`，后续只需加一个 Web App Manifest 和 Service Worker 即可在 iPad Safari “添加到主屏幕”全屏离线游玩，无需 Mac、无需 Xcode、无需 7 天续签。

---

## 4. 多 Agent 协作铁律

1. **严格遵守改动范围**：只允许新建/修改自己任务卡中 `允许改动范围` 列出的文件。
2. **严禁破坏 `src/core/types.ts`**：如需新增字段，先报告给主力统筹统一升级契约。
3. **PowerShell 5.1 友好**：本机默认 Shell 为 Windows PowerShell 5.1，执行命令不要用 `&&` / `||` 或 POSIX 命令。
4. **交接必留痕**：完成任务后必须在 [PROJECT_PLAN.md](file:///c:/AI%20work/AI%20code_slot%20bound%20transplant/docs/PROJECT_PLAN.md) 更新自己的任务状态，并在末尾 **交接日志（Handoff Log）** 追加一条记录（完成时间、修改文件、验证命令与结果、遗留问题）。
