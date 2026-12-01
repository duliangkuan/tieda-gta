# 编辑本部校园模型

用 Blender 4.5 LTS 打开 [stdu-main-campus.blend](../models/stdu-main-campus.blend)。母稿含 **207 个建筑或分体索引、637 个楼层、1,068 个可编辑网格、1,074,239 个多边形和 67 种材质**。在 Blender 的“大纲视图 → 建筑索引”中可按楼名或 UID 找楼，分别选择外壳、屋顶和室内楼层。场景使用米，X 向东、Y 向北、Z 向上。GLB 另见项目的 [Releases](https://github.com/duliangkuan/tieda-gta/releases)。

## 把 Blender 外观修改带入游戏

1. 把母稿另存到本地工作目录。在“编辑模式”调整已有外壳、屋顶、窗檐或装饰，可以为选中的面换用场景中已有的校园材质。
2. 保留对象自定义属性 `uid`、`group` 和 `part`，室内对象还需保留从 0 计数的 `floor_index`。新装饰可以复制同一建筑的外壳对象后编辑网格，保留所属建筑和材质归属。向同一建筑增加多个装饰物时使用不同对象名。
3. 从仓库根目录运行以下命令。将 `my-campus.blend` 换成自己的文件。脚本读取应用修改器及世界变换后的网格，生成包含所有楼层的游戏数据；写入前会校验 UID、楼层和材质映射。

```sh
blender -b my-campus.blend --disable-autoexec --python-exit-code 1 --python tools/model/blend_to_mesh.py -- --out build/edited/main-meshes.json.gz
```

4. 用自己的版本替换 [data/campus/main-meshes.json.gz](../data/campus/main-meshes.json.gz)，保留原数据副本或通过 Git 管理这次改动。运行 `npm ci` 和 `npm run build`，打开构建得到的 HTML 查看效果。调色板来自原始网格数据；若在 Blender 中使用材质副本，可为该材质添加字符串属性 `campus_palette`，值为原始校园材质名。

网格决定画面，建筑足迹、门洞、碰撞墙、家具范围和换层落点由 [main-tour.json](../data/campus/main-tour.json) 驱动。如果编辑改变了室内通行或楼层结构，应同步调整生成器并重建两份数据。已实测把 B001 屋顶升高 0.125 米后仅该屋顶被重新编码，另外 1,067 个对象保持原样。

## 从公开输入重建

普通的游戏构建直接读取已提交的两份 `data/campus/` 数据。要重新生成模型，请使用 Python 3.12，安装固定版本的几何依赖，从仓库根目录依次执行：

```sh
python -m pip install -r tools/model/requirements.txt
python tools/model/survey_from_osm.py --out build/model-survey/survey.geojson
python tools/model/assemble.py main
python tools/model/geometry.py main
python tools/model/qa_geometry.py --input build/model/main-tour.json --report build/model/quality.json
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python tools/model/blender_export.py -- build/model build/model/export
```

- `survey_from_osm.py` 用随库的精简 OSM 快照重建原始室外调查 GeoJSON。快照保留参与建模的节点、道路和公共地物标签，已移除地图编辑者账户字段。
- `assemble.py` 默认使用 [data/model-inputs/](../data/model-inputs) 中已核对的 WGS84 调查和 Overture 快照，进行投影、范围筛选、去重和建筑编号，并在 `build/model/` 写出建筑布局和地理数据库。要试验更新的调查结果，可先复制所选输入并在版本控制中替换相应快照。
- `geometry.py` 创建公共区域、屋顶、立面和各层程序化内景。中央教学楼、春晖楼、新公寓和南门等分别有专项造型。环境变量 `TIEDA_MODEL_BUILD` 可为这两步指定其他临时输出目录。
- `blender_export.py` 从生成的几何导出 `stdu-main-campus.blend` 和 `stdu-main-campus.glb`。仅需导出发布版母稿时，上述命令的第一个目录可直接改成 `data/campus`。对外发布前可运行 `python tools/model/prepare_blend.py build/model/export/stdu-main-campus.blend build/model/public/stdu-main-campus.blend` 清理 Blender 文件浏览器保存的本机用户目录历史。

校验导出时可用以下命令。几何验收中的真实按键测试使用 Node.js 和仓库里的步行控制器。

```sh
blender -b models/stdu-main-campus.blend --disable-autoexec --python-exit-code 1 --python tools/model/reopen.py -- data/campus build/model/blend-check.json
python tools/model/check_exports.py build/model/export/stdu-main-campus.glb
```

## 数据依据与误差

| 内容 | 来源和解释 |
| --- | --- |
| 校区边界、道路和水体 | OSM 关系 7125713。经纬度原始输入投影到 EPSG:32650，再以 `main-tour.json.origin` 为局部平面原点。本部公开用地面约 42.13 万平方米。 |
| 建筑轮廓 | 本部室外调查先取 OSM；Overture 建筑数据补足遥感轮廓。原始多边形可能包括重复屋顶和碎面，程序按空间重叠、场地冲突与面积筛选。新公寓的五个分体使用同一个来源足迹，207 个模型索引包含这类分体。 |
| 楼高和层数 | 优先采用可核实资料。基础教学楼北侧主体有 81 米、地上 19 层的文献依据。低翼、连廊和其他建筑存在影像比例估计、CNBH 10 米栅格估高、按用途估层等不同精度。逐栋参考 `height_basis` 和 `levels_basis`。 |
| 入口和室内 | 游览门与分层由外轮廓、周边道路及部分公开外观线索生成。大多数墙体、房间、垂直交通及家具按用途布置；它们用于游戏探索，不适合作为实际建筑导航、施工或应急资料。 |
| 现场参考 | 作者整理的立面观察与公开文献链接位于 [输入数据目录](../data/model-inputs)。校方全景的拍摄位置与对应楼心分别处理。钟塔等无法实测的位置保留近似标记。 |

复现时使用的 Overture 发布号为 `2026-11-18.0`。若需重新获取上游数据，可额外安装 `tools/model/requirements-survey.txt`，随后运行 `python tools/model/extract_overture.py` 和 `python tools/model/sample_heights.py`。这两步需要联网，结果写入 `build/source-refresh/atlas/`。当前版本使用随库快照即可完整离线重建。

本次在固定依赖下复核，OSM 快照生成的 `survey.geojson`、重生成的 `main-tour.json` 及解压后的 `main-meshes.json.gz` 均与发布数据逐字节相同。未编辑的 Blender 母稿回写也得到相同的未压缩网格。gzip 容器的头部和压缩实现可能改变文件哈希。数据许可与作者归属见 [数据署名](../data/NOTICE.md)。
