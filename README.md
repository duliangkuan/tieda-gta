# 铁大版GTA

一个校友能认路、玩家能自由探索的 Three.js 网页游戏。从石家庄铁道大学本部南门出发，骑车去沁园拍世纪钟，或进图书馆找一排彩色书脊。想换个节奏，可以去原创的星港群岛开跑车、飞特技机，挑战训练靶，看整座岛屿在蘑菇云下崩解，再一键重建。

**[在线试玩](https://duliangkuan.github.io/tieda-gta/)**　·　**[下载单文件 HTML](https://github.com/duliangkuan/tieda-gta/releases/latest/download/tieda-gta.html)**　·　**[Blender 可编辑母稿](models/stdu-main-campus.blend)**　·　**[共建入口](https://github.com/duliangkuan/tieda-gta/issues)**

| 铁大本部 · 追光手记 | 星港沙盒 |
| --- | --- |
| ![骑车经过铁大本部南门的游戏实机画面](docs/images/campus-ride.jpg) | ![驾驶特技机飞过虚构海港的游戏实机画面](docs/images/starport-flight.jpg) |

校园截图中的地理数据来自 © OpenStreetMap contributors 和 Overture Maps Foundation，采用 ODbL 1.0。建筑轮廓、估高与摄影材质的作者及许可见[素材署名](docs/ATTRIBUTION.md)。

## 怎么玩

下载 HTML 后用新版 Chrome 或 Edge 打开。游戏引擎、两个场景、材质和音效都在文件内。手机浏览器有触屏摇杆及操作按钮。

- **星港群岛**　首页选择「进入星港」。按 **V** 换载具，**1–6** 选街机装备，**T** 挑战训练机。**N** 打开两场全图特效演出。演出结束后可以重建岛屿。
- **铁大本部**　首页选择「铁大本部 · 摄影与观光」。用 **WASD** 移动，**B** 骑车，**F** 在楼门口互动，**P** 举相机，**空格** 拍照。校园车库还提供观光车和观光机。摄影主线依次经过南门、沁园世纪钟、图书馆一层和春晖楼门廊。

## 从源码构建

安装 Node.js 20 或更新版本，进入仓库根目录执行：

```sh
npm ci
npm test
npm run build
```

打开 `dist/index.html` 即可玩完整版本。单独的校园版位于 `dist/campus.html`。常规构建读取仓库内的模型数据，只在安装 npm 依赖时需要联网。要编辑模型或重新生成场景，请看[建模说明](docs/MODELING.md)。

| 位置 | 内容 |
| --- | --- |
| [src/starport/](src/starport/) | 群岛、载具、街机装备、可破坏场景、特效与声音 |
| [src/campus-game/](src/campus-game/) | 校园角色与单车、摄影委托、相簿、计时赛、地图与界面 |
| [models/](models/) | 可按建筑、屋顶和楼层编辑的 Blender 母稿 |
| [data/campus/](data/campus/) | 网页构建输入与校园数据库 |
| [tools/model/](tools/model/) | 校园几何生成、Blender 导出与模型工具 |
| [tests/](tests/) | 游戏逻辑与操控验证 |

需要导入其他三维软件时，可从发行页下载[通用 GLB 模型包](https://github.com/duliangkuan/tieda-gta/releases/latest/download/stdu-main-campus-glb.zip)。维护在线试玩时，将测试通过的 `dist/index.html` 同步到 `docs/index.html`；项目站点从 `main` 分支的 `/docs` 发布。

## 校园是怎么还原的

本部模型核对过校方 VR 的 **69 个全景机位**，结合公开建筑轮廓、工程资料和遥感估高建模。首版包含 **207 个可进入的建筑或建筑分区、637 个建模楼层**，这些数值是游戏资产统计。基础教学楼采用北侧高塔与南侧低翼；春晖楼两翼之间保留了可以穿行的架空门廊。缺少逐层资料的建筑使用固定种子生成室内示意布局。玩家可以到实景中去辨认它，也可以带着可靠资料回来纠正它。[学校 VR 全景](https://www.redian720.com/pano/demo/sjztddx/) · [来源与署名](docs/ATTRIBUTION.md)

## 欢迎各路道友共建

熟悉铁大的同学和校友，可以从**自己最熟的那栋楼**开始：报出游戏里的楼名或编号，指出哪扇窗、哪处门廊或哪段道路需要改，附上可公开使用的资料。会 Blender 的道友可以认领一个立面；会写代码的道友可以设计一条摄影委托、完善触屏驾驶，或改进地图导航。能把问题稳定复现、写清楚操作步骤，也是一份实在的贡献。

先在 [Issues](https://github.com/duliangkuan/tieda-gta/issues) 认领或提出想法，再提交 Pull Request。需要提交哪些文件、怎样署名和验收，见[参与共建指南](CONTRIBUTING.md)。

## 许可证

本项目为社区独立制作。原创程序按 [MIT](LICENSE) 开源；可分离的原创模型美术采用 CC BY 4.0。校园派生地理数据库及第三方素材各自适用的许可证、原作者和数据下载位置见[完整署名说明](docs/ATTRIBUTION.md)。项目名称涉及的学校名称及第三方商标，其权利归各自权利人。
