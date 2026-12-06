# 3D 盲盒抓娃娃机 · Holo Blind Box Claw

一款融合 **Three.js 3D 精品潮玩抓娃娃机**、**cannon-es 真实刚体物理引擎** 与 **3D 交互式拆盲盒 + 全息闪卡收藏** 的完整 Web 应用。操控三轴机械天车与三爪机械手抓取机柜中的 3D 盲盒，盲盒落入真实镂空出奖竖井后无缝衔接拉条开盒动画，弹出 5 张带动态全息箔膜与视线追踪表情的 3D 收藏卡。

---

## 效果预览

### 1. 3D 精品抓娃娃机（正面 / 侧面 / 俯视对准）

| 正面全景（机顶 3D 星星雕塑 · 跑马灯箱 · 5 角色海报 · 实时 LED 计数器） |
| :---: |
| ![3D 盲盒抓娃娃机正面全景](docs/claw-front.png) |

| 侧面视角（波普彩虹侧贴 · 摇杆与发光按钮 · 叠放盲盒） | 俯视对准视角（水磨石台面 · 真实镂空出奖井 · 爪部聚光锥） |
| :---: | :---: |
| ![3D 盲盒抓娃娃机侧面视角](docs/claw-side.png) | ![3D 盲盒抓娃娃机俯视视角](docs/claw-top.png) |

### 2. 抓获开盒与 5 张全息闪卡展示

| 抓获的 3D 实体盲盒（支持拖拽撕拉条 / 点击开盒） | 盲盒拆开后的 5 张 3D 全息收藏卡（带彩带喷射与全息反光） |
| :---: | :---: |
| ![抓获 3D 盲盒开盒界面](docs/unbox-box.png) | ![拆盒后 5 张全息收藏卡](docs/unbox-cards.png) |

---

## 核心特性

- **精品潮玩机柜建模**：3D 挤出倒角 Holo 金色星星顶雕、26 颗单 Draw Call `InstancedMesh` 跑马灯珠、防眩光午夜蓝灯箱、蚀刻亚克力玻璃与黄铜玻璃夹、四柱内嵌暖光灯管、水磨石台面、实时 7 段数码 LED 计数屏、波纹橡胶摇杆套、发光投币口与向下聚光锥。
- **cannon-es 真实 3D 刚体物理**：12 个盲盒具备真实质量、摩擦与碰撞音效；左下角出奖口为真实物理镂空通道；支持双盒缝隙识别（瞄准两盒缝隙时准星变琥珀色，下爪后轻推分开两盒避免穿模）、先垂直抬升再居中防刮碰、偏心打滑/卡阻脱爪与重力自由落井。
- **概率抽卡 + 收藏图鉴墙**：开盒支持稀有度权重抽取、每盒保底 Rare+ 槽位、Ultra Rare 累抽保底计数器与首获 `NEW` 徽标；右上角可随时打开**收藏图鉴墙**查看已解锁闪卡、累计抽中次数（`×N`）、未解锁剪影、实时概率公示与保底进度，收藏记录自动持久化至 `localStorage`。
- **移动端竖屏 + 360° 虚拟摇杆适配**：根据屏幕宽高比动态调整 3D 机柜取景视角；移动端自动切换为 360° 模拟虚拟摇杆与大号 `DROP` 按钮，支持安全区（`safe-area-inset`）避让及触觉震动反馈（`navigator.vibrate`）。
- **零重新打包外置 JSON 配置**：内置 `public/config.json`，部署后直接修改 JSON 即可热更新机柜品牌文案、物理抓取难度、盲盒配色皮肤、抽卡概率/保底与卡池配置。
- **两段式无缝开盒体验**：抓中的盲盒系列会原样带入 Stage 2，支持拖拽锯齿拉条或点击撕开盒盖，呈现多层全息反光、视差立体浮出且眼球会跟随光标转动的 3D 收藏卡。

---

## 操作方式

| 按键 / 控件 | 功能 |
| :--- | :--- |
| `W A S D` / `方向键` / 底部方向键 / 移动端 360° 虚拟摇杆 | 移动三轴天车与机械爪 |
| `Space` / `Enter` / `Drop Claw` 按钮 | 下爪抓取盲盒 |
| `C` / `Front · Side · Top` | 切换正面 / 侧面 / 俯视对准视角（亦支持鼠标/单指拖拽旋转、双指或滚轮缩放） |
| `G` / 右上角 `Album` 按钮 | 打开 / 关闭收藏图鉴墙（查看已收集卡片、概率与 Ultra 保底进度） |
| `R` / `Restock` 按钮 | 从顶部雨落补货全部 12 个刚体盲盒 |
| `H` / `Hide Controls` | 收起 / 展开底部控制条 |
| 拆盒界面拖拽拉条或点击盲盒 | 撕开拉条并弹出全息收藏卡，悬停卡片触发全息反光与视线追踪表情 |

---

## 性能优化架构

为确保桌面端高画质与中低端手机的流畅低发热体验，渲染与物理管线内置四项深度优化：

1. **静态机柜几何合批与实例化（降低 Draw Call）**：使用 `BufferGeometryUtils.mergeGeometries` 将约 70 个机柜静态零件（立柱、脚垫、饰条、玻璃夹、螺丝、灯带框架、摇杆底座等）按材质分组合批，同时将控制台 7 条彩虹灯带合并为单个 `InstancedMesh`，与 26 颗 `InstancedMesh` 跑马灯珠共同将静态机柜 Draw Call 压缩至个位数。
2. **贴图分辨率与阴影三档设备分级**：启动时通过 `detectQualityProfile()` 结合屏幕尺寸、`devicePixelRatio` 与 WebGL 能力自动判定 `high / medium / low` 三档——自动缩放程序化 `CanvasTexture` 分辨率（`1.0x / 0.75x / 0.5x`）、像素比与各向异性过滤；低配移动端自动关闭实时 `PCFSoftShadowMap`，改用预烘焙的柔和接触阴影 `InstancedMesh` 贴地渲染，大幅节省显存与 GPU 填充率。
3. **物理引擎待机休眠与瞄准缓存**：未操作且全部刚体盲盒进入 `sleep` 状态、机械爪处于 `ready` 待机时，跳过 `cannon-es` 的 `world.step()`、盲盒矩阵同步与 AABB 瞄准扫描，仅维持轻量灯珠与顶雕旋转动画，显著降低发热与耗电。
4. **首屏优先加载 + 空闲后台分片预热**：首屏仅优先解码 Sparkle 吉祥物核心图层与 5 张机柜海报主体图，其余 20 张 Stage 2 角色表情分层图推迟至浏览器空闲时段（`requestIdleCallback`）后台静默预热，抓中盲盒进入出奖通道时立即触发即时预热确保零白屏。

---

## 项目结构

```text
├── docs/                              # README 展示截图
├── public/
│   └── config.json                    # 外置业务配置（机柜文案、物理、皮肤、抽卡概率、卡池）
├── src/
│   ├── assets/art/                    # 角色与吉祥物分层素材（*.webp）
│   ├── components/
│   │   ├── CollectionDrawer.tsx       # 收藏图鉴墙弹窗（已解锁卡片、计数、概率与保底）
│   │   ├── UnboxOverlay.tsx           # Stage 2：3D 拆盲盒 DOM 结构与顶栏
│   │   └── VirtualJoystick.tsx        # 移动端 360° 模拟虚拟摇杆组件
│   ├── data/
│   │   ├── art.ts                     # 角色素材坐标、分层按需预热与默认皮肤/卡片数据
│   │   └── config.ts                  # config.json 加载器、概率抽卡算法与本地图鉴持久化
│   ├── engine/
│   │   ├── audio.ts                   # Web Audio 合成音效（马达、下爪、纸盒碰撞、滑落、开盒）
│   │   ├── holoEngine.ts              # Stage 2：拆盲盒撕拉交互、卡片弹出、全息卡面物理引擎
│   │   └── claw/
│   │       ├── clawEngine.ts          # Stage 1：Three.js 3D 娃娃机（合批/分级/休眠）+ cannon-es 物理
│   │       └── textures.ts            # 分级缩放程序化 CanvasTexture 与预烘焙接触阴影
│   ├── App.tsx                        # 主页面、图鉴状态管理与桌面/移动端控制台
│   └── index.css                      # 全局样式、移动端竖屏响应式布局、图鉴墙与卡片全息样式
```

---

## 二次定制操作指南

### 零、零代码快速配置（推荐：`public/config.json`）

无需修改 TypeScript 代码或重新打包，直接编辑 `public/config.json`（构建后位于 `dist/config.json`）并刷新页面即可生效：

```json
{
  "cabinet": {
    "brand": "holo",
    "marqueeTitle": "BLIND BOX CLAW",
    "marqueeSubtitle": "SERIES 01 ★ 5 HOLO CARDS INSIDE",
    "sideSubtitle": "BLIND BOX ARCADE  ·  SERIES 01",
    "modelCode": "MODEL HC-01",
    "posterTitle": "COLLECT ALL 5 HOLO CHARACTERS",
    "posterFooter": "TOKYO BOUTIQUE EDITION  ·  FREE PLAY ★"
  },
  "physics": {
    "gravity": -14.5,
    "boxMass": 0.48,
    "clawSpeed": 1.65,
    "enableSlip": true,
    "slipThreshold": 0.24,
    "slipChance": 0.5
  },
  "skins": [
    { "name": "Cobalt", "color": "#2b3ff0" },
    { "name": "Ember", "color": "#f0542c" }
  ],
  "gacha": {
    "cardsPerBox": 5,
    "pityUltraAfter": 3,
    "guaranteeRarePerBox": true,
    "tierWeights": { "common": 58, "rare": 32, "ultra": 10 }
  },
  "cards": [
    { "name": "Blip", "key": "blip", "type": "Spark", "no": "014", "tier": "common", "label": "Common", "mark": "●", "weight": 1.1 }
  ]
}
```

- **调成 100% 必抓模式**：将 `physics.enableSlip` 改为 `false`。
- **调整抽卡出货率与保底**：修改 `gacha.tierWeights`（稀有度权重）、`gacha.cardsPerBox`（每盒出卡数）或 `gacha.pityUltraAfter`（连续未出 Ultra 的保底盒数）。
- **替换品牌与海报标题**：直接修改 `cabinet` 中的任意文案字段。

---

### 一、进阶修改抓娃娃机 3D 外观、视角与物理细节

如需修改材质颜色、几何结构或深度物理规则，可编辑 `src/engine/claw/clawEngine.ts` 与 `src/engine/claw/textures.ts`：

1. **修改机身材质与配色**（`src/engine/claw/clawEngine.ts` 搜索 `Shared PBR Materials`）
   - `matCabinet`：机身奶油白外壳颜色（默认 `#f5f1e8`）
   - `matChampagne`：香槟金金属立柱与边框（默认 `#d7cebe`）
   - `matBrass`：黄铜装饰件、玻璃夹、轴承与摇杆环（默认 `#e0bc6a`）
   - `matCoral` / `matCoralGlow`：珊瑚红摇杆球头、DROP 按钮与出奖口护栏（默认 `#f0542c`）
   - `starMat`：机顶 3D 星星雕塑材质（默认金色 `#ffd966`）

2. **定制灯箱、海报、侧贴、台面与 LED 屏幕排版**（`src/engine/claw/textures.ts`）
   - 分别对应 `createMarqueeTexture()`、`createFrontPosterTexture()`、`createCabinetSideTexture()`、`createBackWallTexture()`、`createControlDeckTexture()`、`createPlayfieldDeckTexture()` 与 `drawLedCounterCanvas()`。

3. **修改相机视角预设**（`src/engine/claw/clawEngine.ts`）
   - 在 `CAMERA_PRESETS` 中调整桌面端正面/侧面/俯视坐标；在 `getResponsivePreset()` 中调整移动端竖屏的拉远距离与俯仰重心。

4. **调整盲盒数量与复杂防卡阻逻辑**（`src/engine/claw/clawEngine.ts`）
   - 搜索 `populateBoxes` 修改 `slots` 坐标数组（默认 12 个盲盒，含 2 个二层叠放盒）。
   - 搜索 `betweenTwo` / `wedgedBetweenTwo` 调节双盒缝隙轻推力度；搜索 `snagTimer` 调节被邻盒卡住后的脱爪灵敏度。

---

### 二、如何修改盲盒样式、配色与包装印刷

1. **快速改系列名与配色**：优先在 `public/config.json` 的 `skins` 数组增删（代码默认兜底值位于 `src/data/art.ts` 的 `PACK_SKINS`），娃娃机内 3D 盲盒与 Stage 2 拆盒界面的包装色会自动同步。
2. **修改娃娃机内 3D 盲盒尺寸与六面贴图**：
   - 物理与几何尺寸：在 `src/engine/claw/clawEngine.ts` 顶部修改 `BOX_W`（`0.5`）、`BOX_H`（`0.68`）、`BOX_D`（`0.26`）。
   - 六面印刷设计：在 `src/engine/claw/textures.ts` 编辑 `createBlindBoxMaterials()`。
3. **修改拆盒界面（Stage 2）的 3D 盲盒文案与外观**：
   - 盒面结构与文字：`src/components/UnboxOverlay.tsx`。
   - 盒体圆角、厚度、拉条与光泽样式：`src/index.css`（搜索 `.pack`、`--pw`、`--ph`、`--pd`、`.zip-band`）。

---

### 三、如何修改盲盒拆开后的卡片与角色立绘

1. **修改卡片名称、编号、稀有度与单卡权重**：
   - 优先在 `public/config.json` 的 `cards` 数组中编辑；`tier` 支持 `'common'`（磨砂星点闪）、`'rare'`（深蓝全息闪）、`'ultra'`（鎏金放射全息闪），`weight` 控制同稀有度内的相对权重。
2. **替换或新增角色分层图片**（`src/assets/art/` + `src/data/art.ts`）
   - 每个角色由 `*_body.webp`（主体）、`*_eye_0.webp` / `*_eye_1.webp`（左右眼）、`*_mouth.webp`（嘴巴）、`*_joy.webp`（悬停开心表情）组成，在 `src/data/art.ts` 的 `ART` 对象中配置 `[left%, top%, width%, src]` 百分比定位。
   - **如果只想用单张整图（不需眼球追踪）**：把 `body` 替换为你的完整插画，并在 `src/engine/holoEngine.ts` 的 `rig()` 函数中只返回 `<img class="body" src="${body}" alt="">`。
3. **修改卡片排版结构与扇形展开动画**（`src/engine/holoEngine.ts`）
   - 搜索 `cardHTML` 修改卡片 DOM（含 `NEW` 徽标与编号分母 `No. ${d.no}/120`）；搜索 `fanPos` / `spread` 调整不同出卡数量下的扇形展开角度与间距。
4. **修改每张卡的专属背景与全息反光特效**（`src/index.css`）
   - 修改 `.common`、`.rare`、`.ultra` 调整稀有度卡框渐变与全息层；新增角色 `key: 'mychar'` 时，在 `src/index.css` 添加 `.mychar { --frame: ...; }` 与 `.mychar .win { background: ...; }` 即可同步生效于拆盒卡片与图鉴墙。

---

## 本地运行

```bash
# 安装依赖
npm install

# 启动开发服务器（端口 3000）
npm run dev

# 类型检查与生产构建
npm run lint
npm run build
```

---

## 技术栈

- **React 19 + TypeScript + Vite 6 + Tailwind CSS 4**
- **Three.js**：PBR 材质、`RoomEnvironment` 棚拍反射、`BufferGeometryUtils.mergeGeometries` 静态合批、`InstancedMesh` 跑马灯/彩虹灯带/接触阴影、三档分级程序化 `CanvasTexture`
- **cannon-es**：3D 刚体动力学、真实镂空出奖通道、空闲休眠跳步与物理碰撞反馈
- **Web Audio API**：零外部音频依赖的程序化机械、碰撞与拆盒音效合成
