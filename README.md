# After the Rain — 雨后小镇

基于 **Three.js + TypeScript + Vite + WebGL2** 构建的写实风格第一人称可漫游三维中世纪山间小镇，用于实际检验 **[Poly Haven](https://polyhaven.com/)** 免费 CC0 高质量三维资产（HDRI、2K PBR 材质与 Meshopt 压缩三维模型）在实时 Web 3D 场景中的视觉表现。

![中央广场 — 雨后黄昏](./docs/images/02_central_square.jpg)

---

## 场景预览

| 小镇入口（石拱门与路牌） | 雨后酒馆（可步入室内） |
|---|---|
| ![小镇入口](./docs/images/01_town_entrance.jpg) | ![酒馆室内](./docs/images/05_tavern_interior.jpg) |

| 西侧狭窄街巷 | 东河与拱形石桥 |
|---|---|
| ![狭窄街巷](./docs/images/03_narrow_alley.jpg) | ![河流与石桥](./docs/images/04_river_stone_bridge.jpg) |

| 北坡观景台俯瞰 | 雨后酒馆室外黄昏 |
|---|---|
| ![北坡观景台](./docs/images/06_hillside_overlook.jpg) | ![酒馆室外](./docs/images/07_tavern_exterior_dusk.jpg) |

---

## Poly Haven 资产实装对比（灰模 vs 最终写实）

场景内置 `1`–`0` 锁机位实时对比快捷键，可直观查看真实模型、PBR 贴图、HDRI 光照、潮湿积水与昼夜切换的差异：

| 区域 | 灰模模式（按键 `2`） | 完整写实（按键 `1`） |
|---|---|---|
| **中央广场** | ![广场灰模](./docs/images/cmp_01_square_greybox.jpg) | ![广场写实](./docs/images/cmp_01_square_final.jpg) |
| **狭窄街巷** | ![街巷灰模](./docs/images/cmp_02_alley_greybox.jpg) | ![街巷写实](./docs/images/cmp_02_alley_final.jpg) |
| **河流石桥** | ![石桥灰模](./docs/images/cmp_03_bridge_greybox.jpg) | ![石桥写实](./docs/images/cmp_03_bridge_final.jpg) |

---

## 快速开始（本地运行）

本仓库仅托管源码、脚本与预览图（约 6 MB），所有 59 套真实 Poly Haven CC0 素材通过内置自动化脚本一键从官方 API 拉取、Meshopt 压缩并缓存到本地（约 345 MB），运行阶段零远程依赖。

需要 **Node.js 20+** 与支持 **WebGL2** 的现代浏览器（推荐 Chrome / Edge）：

```bash
# 1. 安装依赖
npm install

# 2. 自动从 Poly Haven 官方 API 拉取、压缩打包并校验全部 59 套真实 CC0 素材
npm run setup

# 3. 启动本地开发服务器
npm run dev
```

打开终端输出的地址（默认 `http://127.0.0.1:5173/`）即可进入小镇漫步。

---

## 操作说明

| 按键 | 功能 |
|---|---|
| `WASD` + 鼠标 | 第一人称自由行走与视角控制（Pointer Lock） |
| `Shift` / `Space` / `Ctrl` | 奔跑 / 跳跃 / 蹲下 |
| `E` | 场景交互（开关酒馆橡木大门、拨旺壁炉、摇动水井绞盘、阅读路牌、开关观景台篝火） |
| `F` | 开关手电筒 |
| `R` | 返回小镇入口出生点 |
| `P` | 摄影模式（自由飞行，`Q`/`E` 升降，滚轮调焦） |
| `H` | 隐藏 / 恢复全部界面 |
| `F3` | 性能调试面板（实时 FPS、Draw Calls、三角面数、四档画质切换、镜头晃动开关、区域快速传送） |
| `M` | 打开 / 关闭 Poly Haven 素材查看器（含名称、本地预览图、来源链接、分辨率与使用位置） |
| `Esc` | 释放鼠标并呼出极简菜单 |

### 素材对比快捷键（切换时保持摄像机位置与朝向不变）

| 按键 | 效果 |
|---|---|
| `1` | 完整写实场景（PBR + HDRI + 3D 模型 + 后期 + 湿滑积水） |
| `2` | 灰模模式（关闭全部 PBR 贴图，保留树叶轮廓） |
| `3` | 仅基础颜色贴图（关闭法线 / 粗糙度 / AO / 水洼） |
| `4` | 恢复完整 PBR 材质 |
| `5` | 关闭 HDRI，切换为普通环境光 |
| `6` | 恢复 HDRI 环境光照 |
| `7` | 隐藏全部 Poly Haven 下载的 3D 模型 |
| `8` | 恢复全部 3D 模型 |
| `9` | 切换黄昏雨后与白天阴天（双 2K HDRI） |
| `0` | 切换潮湿积水与干燥地面 |

---

## 资产与技术规格

- **真实 Poly Haven CC0 资产**（完整清单见 [`assets-manifest.json`](./assets-manifest.json)）：
  - **2 套 2K HDRI**：`belfast_sunset_puresky`（雨后黄昏）、`kloofendal_overcast_puresky`（阴天白昼）
  - **21 套 2K PBR 材质**：鹅卵石、青苔石板、城堡石墙、风化木材、旧红砖、灰泥墙、青苔瓦/陶瓦/石板瓦、锈蚀铁艺、泥土、苔石、草地、河床碎石、树皮、酒馆木地板、山地岩壁等
  - **36 种 3D 模型**：经 `@gltf-transform` + `meshoptimizer` 量化与 Meshopt 压缩为 `.glb`（木桶、木箱、长椅、圆桌、哥特木椅、木凳、花盆、陶罐、河岸苔石、山坡冷杉、灌木、蕨类、杂草、铁艺路灯、壁灯、油灯、铁艺吊灯、城堡大门等）
- **渲染与优化**：WebGL2 + ACES Filmic Tone Mapping + 4× MSAA + 半分辨率 GTAO + 克制 Bloom + 动态阴影 + 世界空间雨后积水与墙根青苔着色器 + 静态建筑按材质合批 + `InstancedMesh` 植被岩石实例化 + 低/中/高/极高四档画质
- **空间音频**：纯本地 Web Audio API 物理建模 + 3D HRTF 空间化（山谷微风、溪流、屋檐滴水、壁炉燃烧、林间鸟鸣及按地面材质区分的脚步声），无自动播放背景音乐

---

## 许可与致谢

- 项目源码采用 [MIT License](./LICENSE)。
- 3D assets from [Poly Haven](https://polyhaven.com), free and CC0 thanks to donations: https://polyhaven.com/support-us
