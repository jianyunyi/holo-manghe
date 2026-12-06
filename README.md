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
- **两段式无缝开盒体验**：抓中的盲盒系列（Cobalt / Ember / Grape / Pine / Night / Bubblegum）会原样带入 Stage 2，支持拖拽锯齿拉条或点击撕开盒盖，呈现 5 张多层全息反光、视差立体浮出且眼球会跟随光标转动的 3D 收藏卡。

---

## 操作方式

| 按键 / 控件 | 功能 |
| :--- | :--- |
| `W A S D` / `方向键` / 底部方向键 | 移动三轴天车与机械爪 |
| `Space` / `Enter` / `Drop Claw` 按钮 | 下爪抓取盲盒 |
| `C` / `Front · Side · Top` | 切换正面 / 侧面 / 俯视对准视角（亦支持鼠标拖拽自由旋转、滚轮缩放） |
| `R` / `Restock` 按钮 | 从顶部雨落补货全部 12 个刚体盲盒 |
| `H` / `Hide Controls` | 收起 / 展开底部控制条 |
| 拆盒界面拖拽拉条或点击盲盒 | 撕开拉条并弹出 5 张全息收藏卡，悬停卡片可触发全息反光与表情动画 |

---

## 项目结构

```text
├── docs/                          # README 展示截图
├── src/
│   ├── assets/art/                # 角色与吉祥物分层素材（*.webp）
│   ├── components/
│   │   └── UnboxOverlay.tsx       # Stage 2：3D 拆盲盒 DOM 结构与顶栏
│   ├── data/
│   │   └── art.ts                 # 角色素材坐标、5 张卡片数据、6 款盲盒配色、彩虹色带
│   ├── engine/
│   │   ├── audio.ts               # Web Audio 合成音效（马达、下爪、纸盒碰撞、滑落、开盒）
│   │   ├── holoEngine.ts          # Stage 2：拆盲盒撕拉交互、卡片弹出、全息卡面物理引擎
│   │   └── claw/
│   │       ├── clawEngine.ts      # Stage 1：Three.js 3D 娃娃机场景 + cannon-es 刚体物理
│   │       └── textures.ts        # 程序化高清 CanvasTexture（灯箱、海报、侧贴、LED、盲盒六面）
│   ├── App.tsx                    # 主页面与底部控制台
│   └── index.css                  # 全局样式、Stage 2 盲盒包装与卡片全息/稀有度样式
```

---

## 二次定制操作指南

### 一、如何修改抓娃娃机外观、配置与物理参数

抓娃娃机的 3D 结构与物理参数集中在 `src/engine/claw/clawEngine.ts`，所有印刷贴图与图文内容集中在 `src/engine/claw/textures.ts`。

1. **修改机身材质与配色**（`src/engine/claw/clawEngine.ts` 搜索 `Shared PBR Materials`）
   - `matCabinet`：机身奶油白外壳颜色（默认 `#f5f1e8`）
   - `matChampagne`：香槟金金属立柱与边框（默认 `#d7cebe`）
   - `matBrass`：黄铜装饰件、玻璃夹、轴承与摇杆环（默认 `#e0bc6a`）
   - `matCoral` / `matCoralGlow`：珊瑚红摇杆球头、DROP 按钮与出奖口护栏（默认 `#f0542c`）
   - `starMat`：机顶 3D 星星雕塑材质（默认金色 `#ffd966`）

2. **修改灯箱文字、机身海报、侧贴、台面与 LED 屏幕**（`src/engine/claw/textures.ts`）
   - **顶部灯箱**：编辑 `createMarqueeTexture()` 中的 `'holo'`、`'BLIND BOX CLAW'` 与副标题 `'SERIES 01 ★ 5 HOLO CARDS INSIDE'`。
   - **正面 5 角色收藏海报**：编辑 `createFrontPosterTexture()` 的标题、背景渐变和底栏文字（角色图自动读取 `src/data/art.ts` 中的 5 位角色）。
   - **左右侧面波普涂装**：编辑 `createCabinetSideTexture()` 中的品牌字、斜向彩虹条与 `'MODEL HC-01'` 铭牌文字。
   - **背景板 / 控制台丝印 / 水磨石台面**：分别对应 `createBackWallTexture()`、`createControlDeckTexture()`、`createPlayfieldDeckTexture()`。
   - **实时 LED 数码管**：编辑 `drawLedCounterCanvas()` 中的 `'CAUGHT'` / `'BOXES'` 标签和数码管颜色。

3. **修改视角预设与移动范围**（`src/engine/claw/clawEngine.ts` 文件顶部常量）
   ```ts
   // 三个快捷相机视角：[x, y, z] 相机坐标 & target 观察中心
   const CAMERA_PRESETS = {
     front: { pos: [0.36, 3.88, 11.55], target: [0, 3.36, 0] },
     side:  { pos: [8.45, 3.98, 1.45],  target: [0, 3.22, 0] },
     top:   { pos: [0.08, 7.65, 4.35],  target: [0, 2.52, 0.1] },
   };
   ```

4. **调整抓娃娃机物理规律与抓取难度**（`src/engine/claw/clawEngine.ts`）
   - **重力与碰撞弹性**：搜索 `new CANNON.World` 调整 `gravity`（默认 `-14.5`），在 `ContactMaterial` 中修改盒与盒/底板/玻璃的 `friction`（摩擦）与 `restitution`（回弹）。
   - **盲盒总数与堆叠排布**：搜索 `populateBoxes` 修改 `slots` 坐标数组（默认 12 个盲盒，含 2 个二层叠放盒）以及每个盒子的 `mass`（默认 `0.48`）。
   - **天车移动速度 / 下爪与收爪速度**：搜索 `const speed = 1.65`、`cableLen + 1.9 * dt`、`cableLen - 1.55 * dt`。
   - **抓取宽容度、双盒缝隙阈值与偏心打滑概率**：
     - 搜索 `betweenTwo` / `wedgedBetweenTwo` 可调节判定“夹在两盒缝隙间”的距离阈值与轻推力度（`applyImpulse`）。
     - 搜索 `willSlip` 可控制偏心抓起时的掉盒概率（默认仅当 `gripQuality < 0.24` 时有 50% 概率中途滑落；改为 `willSlip = false` 即可 100% 稳抓不掉）。
     - 搜索 `snagTimer` 与 `errDist > 0.56` 可调节盲盒被邻盒卡住后的自动脱爪灵敏度。

---

### 二、如何修改盲盒样式、配色与内容配置

盲盒在 **娃娃机柜内（3D WebGL）** 和 **抓获拆盒界面（Stage 2 3D CSS）** 中共享同一套系列配置，改一处即可联动：

1. **增删或修改盲盒系列名称与主色**（`src/data/art.ts`）
   ```ts
   export const PACK_SKINS: readonly PackSkin[] = [
     ['Cobalt', '#2b3ff0'],
     ['Ember', '#f0542c'],
     ['Grape', '#7a42f0'],
     ['Pine', '#0e9c79'],
     ['Night', '#23273d'],
     ['Bubblegum', '#ec4f9a'],
     // 新增系列示例：['Mint', '#22c55e'],
   ];
   ```
   > 娃娃机中的盲盒与拆盒界面的包装色都会自动同步上述 `PACK_SKINS` 列表。

2. **修改娃娃机内 3D 盲盒的尺寸与六面包装印刷**
   - **盒子物理与几何尺寸**：在 `src/engine/claw/clawEngine.ts` 顶部修改 `BOX_W`（宽 `0.5`）、`BOX_H`（高 `0.68`）、`BOX_D`（厚 `0.26`）。
   - **盒子六面贴图设计**：在 `src/engine/claw/textures.ts` 编辑 `createBlindBoxMaterials()`，可自定义正面的 `PULL TAB ->` 锯齿虚线、品牌 logo、主图吉祥物（默认读取 `ART.sparkle`）、侧边条纹/小圆点以及背面条码与文案。

3. **修改拆盒界面（Stage 2）的 3D 盲盒文案与外观**
   - **盒面文案结构**：打开 `src/components/UnboxOverlay.tsx`，修改 `.lid-mark`（顶盖文字）、`.side-txt`（左右侧面文案）、`.tag`（拉条提示 `Pull tab ⟶`）、`.foot`（左下/右下角标）以及 `.skin.back`（背面说明与概率图例）。
   - **盒子视觉样式（圆角、厚度、尺寸、光泽、撕条颜色）**：打开 `src/index.css` 搜索 `/* ---------- pack` 或 `.pack`，调整 `--pw`（盒宽）、`--ph`（盒高）、`--pd`（盒厚）以及 `.zip-band`、`.box-frame` 等样式。

---

### 三、如何修改盲盒拆开后的卡片

盲盒拆开后弹出的卡片由 **角色素材 + 卡片数据配置 + 卡面样式 + 弹出逻辑** 四部分组成：

1. **替换或新增角色图片**（`src/assets/art/` + `src/data/art.ts`）
   - 每个角色采用分层 `.webp` 透明图（身体 + 左右眼球 + 嘴巴 + 悬停开心表情），从而支持眨眼和眼球跟随鼠标：
     - `*_body.webp`：角色主体
     - `*_eye_0.webp` / `*_eye_1.webp`：左右眼
     - `*_mouth.webp`：默认嘴巴
     - `*_joy.webp`：光标悬停卡片时切换的开心表情
   - **最简单换图方式**：直接用同尺寸透明 PNG/WebP 替换 `src/assets/art/` 下对应文件，并在 `src/data/art.ts` 的 `ART` 对象里微调 `[left%, top%, width%, src]` 百分比定位即可。
   - **如果只想用一张整图（不需要眼睛跟随动效）**：把 `body` 设为你的整张角色插画，然后在 `src/engine/holoEngine.ts` 的 `rig()` 函数中只返回 `<img class="body" src="${body}" alt="">` 即可。

2. **修改卡片名称、属性标签、编号、稀有度与出卡数量**（`src/data/art.ts`）
   ```ts
   export const CARD_DATA: readonly CardSpec[] = [
     { name: 'Blip',  key: 'blip',  type: 'Spark', no: '014', tier: 'common', label: 'Common',    mark: '●'  },
     { name: 'Cubit', key: 'cubit', type: 'Block', no: '027', tier: 'common', label: 'Common',    mark: '●'  },
     { name: 'Facet', key: 'facet', type: 'Prism', no: '063', tier: 'rare',   label: 'Rare',      mark: '◆'  },
     { name: 'Ringo', key: 'ringo', type: 'Orbit', no: '088', tier: 'rare',   label: 'Holo rare', mark: '◆◆' },
     { name: 'Nova',  key: 'nova',  type: 'Star',  no: '120', tier: 'ultra',  label: 'Ultra rare', mark: '★' },
   ];
   ```
   - `tier` 决定卡框和全息等级，内置 `'common'`（磨砂星点闪）、`'rare'`（深蓝全息闪）、`'ultra'`（鎏金放射全息闪）。
   - `CARD_DATA` 数组里有多少项，拆开盲盒就会按顺序洗牌/弹出多少张卡（默认 5 张）；若需改为从大卡池里**随机抽取 N 张或按稀有度权重抽卡**，可在 `src/engine/holoEngine.ts` 搜索 `CARD_DATA` 替换成自己的抽卡函数。

3. **修改卡片排版结构、编号总集数与交互动画**（`src/engine/holoEngine.ts`）
   - 搜索 `cardHTML`（约第 71 行）：可修改卡片 DOM 结构、总编号分母 `No. ${d.no}/120`、新增攻击力/简介字段等。
   - 搜索 `fanPos` / `spread`：可调整 5 张卡扇形展开的角度、间距与缩放比例。

4. **修改每张卡的专属背景、卡框配色与全息反光特效**（`src/index.css` 第 742–1060 行）
   - **稀有度通用样式**：修改 `.common`、`.rare`、`.ultra` 下的 `--frame`（卡框渐变）、`--text`（文字色）、`--edge`（3D 卡片厚度边颜色）和 `.holo` 全息层混合模式。
   - **单角色专属卡窗背景**：修改 `.blip .win`、`.cubit .win`、`.facet .win`、`.ringo .win`、`.nova .win`；如果新增了 `key: 'mychar'` 的角色，只需在 `src/index.css` 中增加 `.mychar { --frame: ...; }` 和 `.mychar .win { background: ...; }` 即可生效。
   - **彩虹全息色带**：在 `src/data/art.ts` 的 `RAINBOW_BANDS` 与 `src/index.css` 的 `--rainbow` 中统一调整。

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
- **Three.js**：PBR 材质、`RoomEnvironment` 棚拍反射、`InstancedMesh` 跑马灯、程序化 `CanvasTexture`
- **cannon-es**：3D 刚体动力学、真实镂空出奖通道与物理碰撞反馈
- **Web Audio API**：零外部音频依赖的程序化机械与拆盒音效合成
