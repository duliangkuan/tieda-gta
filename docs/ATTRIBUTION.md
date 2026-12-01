# 素材署名与许可

本项目的署名为 **铁大版GTA项目贡献者**。程序、美术和校园地理数据库分别授权。再发布游戏、截图或模型时，请同时核对其中实际使用的内容。单文件 HTML 中嵌入的第三方代码、地理数据和纹理仍适用各自的许可。

| 内容 | 许可与署名 | 在仓库中的位置 |
|---|---|---|
| 贡献者原创的程序、构建脚本和测试 | 铁大版GTA项目贡献者，MIT。复制代码或其实质性部分时保留版权声明和许可文本。 | [项目 LICENSE](../LICENSE)、[程序](../src)、[工具](../tools)、[测试](../tests) |
| 可独立识别的原创美术表达 | 铁大版GTA项目贡献者，CC BY 4.0。包括原创角色、无品牌载具、架空星港美术、程序生成的美术构件、原创合成音效与配乐，以及星港菜单里的实机特效缩略图。复制或改编时注明来源、许可和修改。 | [星港](../src/starport)、[校园摄影游戏](../src/campus-game)、[CC BY 4.0 全文](../LICENSES/CC-BY-4.0.txt) |
| 校园地理数据库及其修改、结构化整合 | 校园底图含 OpenStreetMap 和 Overture Buildings，派生数据库按 ODbL 1.0 提供。个别上游内容还有下文列出的署名。 | [本版可机读数据](../data/campus)、[模型输入和来源记录](../data/model-inputs)、[ODbL 1.0 全文](../LICENSES/ODbL-1.0.txt) |
| 校园模型、混合网格和校园实机画面 | 楼脚、位置和场地关系源自前述数据库，原创立面、道具和示意室内的可分离表达采用 CC BY 4.0。渲染作品保留地理数据署名。 | [校园模型](../models)、[场景对象及来源字段](../data/campus/main-tour.json) |
| 校园地表和天空的影像素材 | ambientCG，CC0 1.0。当前实现使用处理后的图集和天空上半球。 | [校园美术素材](../src/campus-game/assets)、[CC0 1.0 全文](../LICENSES/CC0-1.0.txt) |

## 校园数据

- **© OpenStreetMap contributors**。校区边界、已标绘建筑、道路、水面和部分地标来自 OpenStreetMap。校本部的源对象是 relation 7125713。项目选取校区及邻近区域，将 WGS84 经纬度投影到米制坐标，并对部分场地、楼名和建筑体量作了核对或近似处理。[校区源对象](https://www.openstreetmap.org/relation/7125713) · [版权与许可](https://www.openstreetmap.org/copyright)
- **Overture Maps Foundation**。使用 2026-11-18.0 发布的 Buildings 主题，从原始 GeoParquet 选取轮廓，合并 OSM 重复项，保留适用的 GERS/OSM 标识、名称和来源信息。Overture 的 Buildings 主题整体采用 ODbL。此版本用到的轮廓上游包括 OSM 和 East Asian Buildings。[版本目录](https://stac.overturemaps.org/2026-11-18.0/buildings/building/collection.json) · [实际分块](https://stac.overturemaps.org/2026-11-18.0/buildings/building/00477/00477.json) · [Overture 官方署名表](https://docs.overturemaps.org/attribution/)
- **Qian Shi、Jiajun Zhu、Zhengyu Liu、Haonan Guo、Mengxi Liu、Zihong Liu、Xiaoping Liu**。*A first high-quality vector data of buildings in East Asian countries based on a comprehensive large-scale mapping framework*，Zenodo，2023 年 7 月 22 日，DOI 10.5281/zenodo.8174931，原始数据采用 CC BY 4.0。项目使用经 Overture 整合的相关轮廓。部分机器提取轮廓可能碎裂、漏检或误识别。[原始数据集](https://zenodo.org/records/8174931) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Wanben Wu**。*CNBH-10 m: A first Chinese building height at 10 m resolution*，2020 年高度产品，2023 年 4 月更新，DOI 10.5281/zenodo.7923866，CC BY 4.0。项目把 10 米像元按建筑轮廓汇总，覆盖充分时取有效像元中位数，作为带来源字段的高度估计。实测资料、遥感估算和按典型层高推算见各建筑的 `height_basis`、`levels_basis` 等字段。[高度数据集](https://zenodo.org/records/7923866) · [研究方法](https://eprints.soton.ac.uk/477477/1/1_s2.0_S0034425723001293_main.pdf)

在游戏来源面板、公开展示、截图图注或模型说明中，可使用下面的署名，并保留可访问的链接。

> 校园地理数据 © OpenStreetMap contributors、Overture Maps Foundation，ODbL 1.0。东亚建筑轮廓来源包括 Qian Shi 等，遥感建筑高度来源为 Wanben Wu（均为 CC BY 4.0）。铁大版GTA项目贡献者整理数据并制作原创模型。[完整署名](https://github.com/duliangkuan/tieda-gta/blob/main/docs/ATTRIBUTION.md) · [可机读数据](https://github.com/duliangkuan/tieda-gta/tree/main/data/campus)

发布修改过的地理数据库，或公开使用由该派生数据库制作的作品时，请按 ODbL 第 4 节保留署名、标明变更并提供获取适用派生数据库或可重建变更的途径。发布分支或发行版时，上面两个链接应指向对应提交或标签。数据库的相同方式共享条款针对数据库，作品中的独立原创美术按其列明的许可使用。[ODbL 法律文本](https://opendatacommons.org/licenses/odbl/1-0/)

## 图集、天空和软件

校园的 `surface-atlas.jpg` 由 ambientCG 的三张色彩图缩放并拼成，分别是 [Asphalt031](https://ambientcg.com/a/Asphalt031)、[Concrete049](https://ambientcg.com/a/Concrete049) 和 [Plaster001](https://ambientcg.com/a/Plaster001)。`sky-upper.jpg` 使用 DaySkyHDRI023A 的上半球并作显示色调处理。感谢 ambientCG 发布 CC0 素材。[DaySkyHDRI023A](https://ambientcg.com/a/DaySkyHDRI023A) · [ambientCG 授权说明](https://docs.ambientcg.com/license/)

浏览器运行时使用 **Three.js r160 / npm 0.160.0**，Copyright © 2010–2023 three.js authors，MIT。其 `ShapeGeometry` 的多边形三角化实现采用由 Three.js 移植的 Mapbox **Earcut 2.2.4**，Copyright (c) 2016, Mapbox，ISC。两份上游许可均随附。分发包含这些实现的打包文件时一并保留。[Three.js](https://github.com/mrdoob/three.js/tree/r160) · [Three.js 许可副本](../LICENSES/Three.js-MIT.txt) · [Earcut 移植源码](https://github.com/mrdoob/three.js/blob/r160/src/extras/Earcut.js) · [Earcut 许可副本](../LICENSES/Earcut-ISC.txt)

esbuild 用于构建，Blender 用于模型编辑与导出。开发机上安装的程序及开发依赖按其上游条款获取。游戏的角色、车、飞机、声音和星港街景使用项目自身的几何、材质与声音生成代码。[esbuild](https://github.com/evanw/esbuild) · [Blender](https://www.blender.org/about/license/)

## 建筑核对与名称

建筑形态核对参考了石家庄铁道大学官网链接的 69 个校园全景机位、公开建筑研究和建设方完工报道。例如，高力强等人在论文中给出基础教学楼主体的高度及层数。春晖楼的架空通廊及西区新公寓的分块结合照片比例建模。机位、照片和论文分别属于各自发布者。仓库用独立编写的观察记录和原创几何表达这些特征，室内隔断与可行走布局中的示意部分应继续标注。请使用原站核对，引用原图须另行核实授权。[学校官网](https://www.stdu.edu.cn/) · [官方链接的校园全景](https://www.redian720.com/pano/demo/sjztddx/) · [基础教学楼运行数据研究，第 2 页](https://www.labxing.com/files/lab_publications/996-1585042957-tUqFZQ2w.pdf#page=2) · [中国铁建新公寓完工报道](https://www.sina.cn/news/detail/4816886174587780.html)

石家庄铁道大学的校名、校徽及其他第三方标识，以及 Rockstar Games、Grand Theft Auto、GTA 等名称和商标，权利归各自权利人。项目名称用于描述这项民间创作。上述开放许可限于项目贡献者有权授权的内容。使用名称、标识或宣传材料时应避免暗示学校、地图提供方或相关游戏厂商提供授权或背书。
