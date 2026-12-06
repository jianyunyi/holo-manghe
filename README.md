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

- **精品潮玩机柜建模与光影进阶**：3D 挤出倒角 Holo 金色星星顶雕、26 颗单 Draw Call `InstancedMesh` 跑马灯珠、防眩光午夜蓝灯箱、蚀刻亚克力玻璃与黄铜玻璃夹、四柱内嵌暖光灯管、水磨石台面、实时 7 段数码 LED 计数屏、波纹橡胶摇杆套与向下聚光锥；桌面端高配档开启半分辨率轻量 `UnrealBloomPass`，全档位灯管/按钮/爪芯配备径向发光光晕。
- **取物仓倾斜滑道与仪式感开盒**：盲盒落入真实镂空出奖井后，沿下柜倾斜滑道物理滚落、撞开半透明取物门并停留在发光取物口，镜头自动聚焦推近，支持直接点击 3D 取物仓盲盒（或点击按钮 / 按空格）无缝衔接 Stage 2 拉条开盒。
- **cannon-es 真实刚体物理与街机技巧玩法**：支持**甩爪惯性**（轻推摇杆后立刻下爪可借惯性扫抓/推盒）、**卡边推落**（用爪尖轻推靠近出奖井边缘的盲盒直接滚落出奖）、双盒缝隙识别以及**抓力能量条 / 累计抓取保底**（连续未抓中自动充能至 `100% MAX GRIP`，下次下爪零滑脱且抓力强化）。
- **概率卡池 + SSR 隐藏款 + Holo Coins 收藏图鉴**：每盒动态开出 3～5 张收藏卡，含低概率 **✦✦ SSR 隐藏款（Eclipse Nova）** 与累抽保底；重复卡自动分解为 **✦ Holo Coins**，可在收藏图鉴墙内直接兑换 `MAX GRIP` 充能或合成一张未解锁卡片。
- **微信 / 抖音 H5 营销活动与服务端防篡改**：内置 `WeixinJSBridgeReady` / `ToutiaoJSBridgeReady` 音频自动唤醒、一键 Canvas 合成带真实二维码的战绩分享海报（支持长按保存与 PNG 下载），以及基于 Express `server.ts` 的服务端权威判定与 HMAC 一次性中奖票据校验。
- **移动端竖屏 + 360° 虚拟摇杆 + 零打包外置配置**：支持移动端 360° 虚拟摇杆、安全区避让与触觉震动；通过 `public/config.json` 即可热更新品牌文案、物理参数、盲盒皮肤与卡池掉率。

---

## 操作方式

| 按键 / 控件 | 功能 |
| :--- | :--- |
| `W A S D` / `方向键` / 底部方向键 / 移动端 360° 虚拟摇杆 | 移动三轴天车与机械爪（快速甩动摇杆后下爪可触发「甩爪」惯性） |
| `Space` / `Enter` / `Drop Claw` 按钮 | 下爪抓取 / 处于取物态时打开取物口盲盒 |
| 直接点击发光的 3D 取物口盲盒 | 拾取滑出的盲盒进入 Stage 2 拆盒 |
| `C` / `Front · Side · Top` | 切换正面 / 侧面 / 俯视对准视角（亦支持鼠标/单指拖拽旋转、双指或滚轮缩放） |
| `G` / 右上角 `Album` 按钮 | 打开 / 关闭收藏图鉴墙（查看已收集卡片、概率、保底进度并用 Holo Coins 兑换） |
| `R` / `Restock` 按钮 | 从顶部雨落补货全部 12 个刚体盲盒 |
| `H` / `Hide Controls` | 收起 / 展开底部控制条 |
| 拆盒界面拖拽拉条或点击盲盒 | 撕开拉条并弹出全息收藏卡，完成后点击 `Share Poster` 生成带二维码的战绩海报 |

---

## 微信 / 抖音小游戏与外部 H5 营销活动页适配指南

本项目已内置针对 **微信浏览器（WeChat H5）、微信小程序 `<web-view>`、抖音 / 头条 App 内嵌 H5 及小游戏容器** 的全套生产级适配能力，按以下四个步骤即可直接上线营销活动：

### 1. 微信 / 抖音浏览器 Web Audio 音频自动唤醒

移动端微信 iOS WebView 与抖音内嵌浏览器默认会锁定 `AudioContext`，导致首击静音或切回前台后无声。项目已在 `src/utils/h5Bridge.ts` 与 `src/engine/audio.ts` 中自动完成以下适配：

- **微信 WebView**：监听 `WeixinJSBridgeReady`（若桥接已就绪则立即调用 `WeixinJSBridge.invoke('getNetworkType', {}, wake)`）在 iOS 微信中提前解冻 Web Audio。
- **抖音 / 头条 / 支付宝 WebView**：同步监听 `ToutiaoJSBridgeReady`、`AlipayJSBridgeReady` 与首次捕获阶段 `touchstart` / `pointerdown`。
- **切后台恢复**：监听 `visibilitychange` 与 `pageshow`，玩家转发海报或切回活动页时自动 `ctx.resume()` 恢复音效。

> 如需在微信 H5 中自定义分享卡片标题/缩略图，只需在后端签发微信 JSSDK 签名，并在 `index.html` 引入 `https://res.wx.qq.com/open/js/jweixin-1.6.0.js`，配置 `wx.updateAppMessageShareData` 与 `wx.updateTimelineShareData` 即可。

### 2. 嵌入微信小程序 / 抖音小游戏 `<web-view>` 通信

当 H5 页面通过 `<web-view src="https://你的域名/" />` 嵌入微信或抖音小程序时：

1. **配置业务域名**：在微信公众平台 / 抖音开发者后台将该 H5 的 HTTPS 域名加入「业务域名」白名单（需启用 HTTPS 并部署校验文件至 `public/`）。
2. **动态更新小程序转发标题**：拆盒展示卡片后，`src/utils/h5Bridge.ts` 中的 `notifyMiniProgramShare()` 会自动向宿主发送消息：
   ```ts
   // 微信/抖音小程序 <web-view bindmessage="onWebMessage" /> 中接收：
   // { type: 'holo_claw_share', title, cardName, rarity, receiptId }
   ```
   小程序侧只需在 `onWebMessage` 缓存最新 `title` 并在 `onShareAppMessage()` 中返回，即可实现「抽中 SSR 后右上角转发自动带上战绩标题」。
3. **小游戏纯 Canvas 容器迁移建议**：若需要打包为原生微信小游戏 / 抖音小游戏（非 `<web-view>`），保留 `src/engine/claw/`（Three.js + cannon-es）直接绑定小游戏主 `canvas` 并引入官方 `weapp-adapter`；将 Stage 2 DOM 拆盒层改为 Three.js 3D 卡片展示或轻量 Canvas 2D 动效即可，服务端 `/api/*` 协议与 `public/config.json` 配置可 100% 复用。

### 3. 一键合成带二维码的 Canvas 战绩分享海报

在 Stage 2 拆盒展开卡片后，底部会自动出现 **`Share Poster`**（抽中 Ultra Rare / SSR Hidden 时高亮为鎏金 **`Share Ultra Poster` / `Share SSR Poster`**）按钮：

- 由 `src/utils/sharePoster.ts` 在离屏 `900×1440` 高清 Canvas 上实时合成：自动选取本次最高稀有度卡片、叠加真实 WebP 分层角色立绘与全息金属卡框、印制服务端核验编号（`VERIFIED DROP #XXXXXXXX`），并使用 `qrcode` 库生成**真实可扫二维码**。
- **微信 / 抖音长按保存适配**：弹窗内渲染的是标准 PNG `<img>`（显式开启 `-webkit-touch-callout: default`），微信/抖音用户**直接长按海报即可保存相册或发送给好友**；桌面端与普通手机浏览器同时支持一键下载 PNG 与复制活动链接。
- **自定义推广二维码落地页**：默认二维码指向当前页纯净 URL 并附带 `?from=poster&card=<编号>`；若活动需要带上渠道号/邀请人 UID，可在 `src/utils/sharePoster.ts` 中调整 `getSafeShareUrl({ from: 'poster', inviter: uid })`。

### 4. 服务端权威防篡改判定（防止前端篡改抓力与掉率）

为防止营销活动中被抓包/控制台修改 `config.json`、强制 `enableSlip = false` 或伪造 SSR 中奖结果，项目通过全栈 Express 后端 **`server.ts`** 实现了完整的服务端权威判定链路：

```text
1. 页面启动   POST /api/session
              └─ 服务端签发 HMAC Bearer 会话令牌（仅存前端 JS 内存，不落 localStorage）

2. 机械爪抓取 POST /api/claw/attempt  { gripQuality, skinName, hadContact, edgePushed }
              └─ 服务端结合服务端本地 config.json 与服务端记录的 missedStreak/保底状态，
                 使用 CSPRNG (crypto.randomInt) 独立判定是否打滑；
                 通过校验后签发带过期时间的【一次性 HMAC winToken】（防重放、防伪造、限频）

3. 取物拆盒   POST /api/gacha/open    { winToken }
              └─ 服务端 timingSafeEqual 验签并原子核销 winToken，
                 由服务端执行 3~5 张卡池抽取、Rare+/Ultra/SSR 保底与重复卡转金币，
                 返回 cards、coinsEarned 与核验回执 receiptId

4. 积分兑换   POST /api/coins/spend   { action: 'super_grip' | 'craft_card' }
              └─ 服务端校验真实金币余额并扣减，激活服务端 MAX GRIP 标记或发放未解锁卡
```

**生产环境上线 Checklist（营销活动必读）**：
- **环境变量密钥**：在生产服务器配置环境变量 `SESSION_SECRET`（32 位以上随机字符串），避免多实例重启导致会话签名不一致。
- **接入真实账号与持久化存储**：`server.ts` 当前使用内存 `Map` 保存演示会话；正式营销活动建议将 `sessions` 替换为 **Redis**（存储一次性 `winToken` 核销与限频计数）+ **PostgreSQL / MySQL**（绑定微信 OpenID / 抖音 UnionID 记录中奖流水、库存扣减与实物发奖核销）。
- **静态托管降级兼容**：若你只部署纯静态前端（如 GitHub Pages 无 Node 后端），`src/services/gameApi.ts` 会自动检测 `/api/session` 不可达并平滑回退至本地演示模式，保证静态预览依然完整可玩。

---

## 性能优化架构

为确保桌面端高画质与中低端手机的流畅低发热体验，渲染与物理管线内置四项深度优化：

1. **静态机柜几何合批与实例化（降低 Draw Call）**：使用 `BufferGeometryUtils.mergeGeometries` 将约 70 个机柜静态零件按材质分组合批，同时将控制台彩虹灯带与 26 颗跑马灯珠合并为 `InstancedMesh`，将静态机柜 Draw Call 压缩至个位数。
2. **贴图分辨率、阴影与辉光三档设备分级**：启动时通过 `detectQualityProfile()` 自动判定 `high / medium / low` 三档——自动缩放程序化 `CanvasTexture` 分辨率（`1.0x / 0.75x / 0.5x`）与各向异性过滤；低配移动端关闭实时阴影改用预烘焙柔和接触阴影 `InstancedMesh`；`UnrealBloomPass` 仅在桌面高配独立/核显硬件加速环境启用。
3. **物理引擎待机休眠与瞄准缓存**：未操作且全部刚体盲盒进入 `sleep` 状态、机械爪处于 `ready` 待机时，跳过 `cannon-es` 的 `world.step()` 与 AABB 扫描，仅维持轻量灯珠与顶雕旋转动画，降低手机发热耗电。
4. **首屏优先加载 + 空闲后台分片预热**：首屏仅优先解码 Sparkle 吉祥物与 5 张海报主体图，其余 20 张 Stage 2 角色表情图层推迟至 `requestIdleCallback` 后台预热，盲盒落井滑出时立即预热确保零白屏。

---

## 项目结构

```text
├── server.ts                          # Express 全栈服务端（权威抓取/抽卡判定、HMAC 票据、Vite 挂载）
├── docs/                              # README 展示截图
├── public/
│   └── config.json                    # 外置业务配置（机柜文案、物理/保底、皮肤、SSR 卡池与金币分解）
├── src/
│   ├── assets/art/                    # 角色与吉祥物分层素材（*.webp）
│   ├── components/
│   │   ├── CollectionDrawer.tsx       # 收藏图鉴墙（SSR 隐藏款、Holo Coins 余额与积分兑换）
│   │   ├── SharePosterModal.tsx       # 战绩分享海报预览弹窗（长按保存 / 下载 PNG / 复制链接）
│   │   ├── UnboxOverlay.tsx           # Stage 2：3D 拆盲盒与分享海报入口
│   │   └── VirtualJoystick.tsx        # 移动端 360° 模拟虚拟摇杆组件
│   ├── data/
│   │   ├── art.ts                     # 角色素材坐标、分层按需预热与默认皮肤/卡片数据
│   │   └── config.ts                  # config.json 加载器、概率抽卡算法与本地缓存
│   ├── services/
│   │   └── gameApi.ts                 # 服务端权威接口 SDK（内存 Bearer 会话、票据兑换、静默降级）
│   ├── utils/
│   │   ├── h5Bridge.ts                # 微信/抖音音频唤醒监听与小程序 web-view 通信桥
│   │   └── sharePoster.ts             # 900×1440 Canvas 战绩海报合成与真实二维码生成
│   ├── engine/
│   │   ├── audio.ts                   # Web Audio 合成音效（已内置微信/抖音唤醒桥）
│   │   ├── holoEngine.ts              # Stage 2：拆盲盒撕拉交互、卡片弹出、全息卡面物理引擎
│   │   └── claw/
│   │       ├── clawEngine.ts          # Stage 1：Three.js 3D 娃娃机（滑道/辉光/合批）+ cannon-es 物理
│   │       └── textures.ts            # 分级缩放程序化 CanvasTexture、接触阴影与径向光晕贴图
│   ├── App.tsx                        # 主页面、抓力能量条、取物口交互与控制台
│   └── index.css                      # 全局样式、SSR 全息样式、海报弹窗与移动端响应式布局
```

---

## 二次定制操作指南

### 零、零代码快速配置（推荐：`public/config.json`）

无需修改 TypeScript 代码或重新打包，直接编辑 `public/config.json`（服务端会自动监听文件修改时间热重载）：

```json
{
  "cabinet": {
    "brand": "holo",
    "marqueeTitle": "BLIND BOX CLAW",
    "marqueeSubtitle": "SERIES 01 ★ 3–5 CARDS + SSR HIDDEN"
  },
  "physics": {
    "gravity": -14.5,
    "boxMass": 0.48,
    "clawSpeed": 1.65,
    "enableSlip": true,
    "slipThreshold": 0.24,
    "slipChance": 0.5,
    "pityMaxPowerAfter": 3,
    "edgePushStrength": 1.0
  },
  "gacha": {
    "cardsPerBoxMin": 3,
    "cardsPerBoxMax": 5,
    "pityUltraAfter": 3,
    "guaranteeRarePerBox": true,
    "tierWeights": { "common": 55, "rare": 30, "ultra": 12, "secret": 3 },
    "duplicateCoins": { "common": 15, "rare": 45, "ultra": 120, "secret": 300 }
  }
}
```

- **调整抓力保底与推盒力度**：修改 `physics.pityMaxPowerAfter`（连续抓空几次充满 MAX GRIP）与 `physics.edgePushStrength`（卡边推落力度）。
- **调整抽卡数量、SSR 概率与重复卡金币**：修改 `gacha.cardsPerBoxMin/Max`、`gacha.tierWeights.secret` 与 `gacha.duplicateCoins`。

---

## 本地运行与生产部署

```bash
# 安装依赖
npm install

# 启动全栈开发服务器（Express + Vite，端口 3000）
npm run dev

# 类型检查与前端生产构建
npm run lint
npm run build

# 启动生产服务（建议配置环境变量 SESSION_SECRET）
NODE_ENV=production SESSION_SECRET="replace-with-32-byte-random-hex" npm start
```

---

## 技术栈

- **前端**：React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + Three.js（合批、`InstancedMesh`、`UnrealBloomPass`）+ cannon-es 3D 刚体物理 + Web Audio API + `qrcode`
- **后端**：Node.js 22 + Express 4（服务端权威抓力/抽卡判定、HMAC-SHA256 一次性票据、CSPRNG 随机抽卡）

