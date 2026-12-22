# 创意工坊

[打开本机工坊](http://127.0.0.1:38164/#workshop) · [模型格式](models.md) · [对话和版本](agent.md) · [排队与交接](queue.md)

## 从站内选一件

1. 登录页选择「创意工坊」，或登录后从侧栏进入。点「站内模型」，试着搜索「随手盘」。
2. 打开「双格随手盘」，核对外形尺寸与成型空间。点「查看 3D」旋转检查，预览本身不会占用个人模型库。图片色彩是渲染示例，选料看当前库存和料槽。
3. 选「设置打印」进入参数页，或选「带入对话」先问助手。问题需要本人发送。想晚些再决定，点「仅加入模型库」。三种选择都会把模型加入个人模型库。
4. 提交前核对机型、摆放、比例、支撑、耗材、份数和可见范围。只有确认提交后才排队。队列里的模型由机主审核并切片。

## 从 MakerWorld 选一件

1. 「MakerWorld」页签在站内搜索精选条目和自己保存的链接，支持名称、类别和模型编号。也可选择「中国站搜索」或「国际站搜索」到原站继续查找。只有打开外部搜索才会将搜索词交给对应站点。
2. 已有作品链接时，点「添加链接」，粘贴 HTTPS 模型详情页地址，选填名称，点「保存并查看」。链接会保留原站、模型编号和可识别的打印配置编号。中国站和国际站编号分开处理。短链接请先在原站展开。
3. 点「打开原作」，检查作者、许可、适用机型、板数、配置和装配说明。按原站要求登录或验证并下载。上传给他人代打、收费和销售实物可能涉及不同授权，请先核对[作者的许可条件](https://blog.bambulab.com/empowering-our-creators-with-new-commercial-license-membership/)。权限不明时先联系作者。
4. 回到作品卡的「导入已下载的模型」，选文件或拖入，确认自己有权上传和使用，再选打印、对话或仅入库。请核对实际文件与所选作品是否对应，网址不能验证文件来源。

**格式限制**　每次导入一件，最大 80 MiB。支持 STL、OBJ 和源模型 3MF。站点只读取几何，不接收切片指令或内嵌 G-code，不套用 MakerWorld 的参数、耗材、支撑或颜色映射。复杂多板项目建议先在 Bambu Studio 分板检查，按需导出目标零件的 STL，再核实尺寸与方向。

**保存范围**　收藏、最近查看和自存链接默认按账号保存在当前标签页，分别最多 128、30 和 100 项。浏览器禁止保存时只在当前页面可用。移除链接或清空浏览记录不会删除个人模型库里的文件，也不会撤销已提交的任务。

在「收藏」「最近」或「MakerWorld」页签勾选「在此设备保留收藏、链接和最近记录 30 天」。从最后一次更新起算，过期后再次读取时清理。退出登录后副本仍留在此浏览器，请只在个人设备上开启。取消勾选会移除长期副本，保留当前标签页的列表。「最近 → 清空记录」只清除浏览历史。工坊记录不含模型文件，不跨设备同步，和对话历史分别设置。

## 模型和图片来源

[站内目录](../src/workshop/catalog.mjs)包含 9 件模型。弦纹花器、双格随手盘、斜倚手机架、旋涡小花盆、四槽理线座、折面笔筒、孔径试片和十位批头座由项目生成，随项目按 [MIT](../LICENSE) 发布。产品图由项目根据模型渲染。展示效果不代表实物试打结果。[对话欢迎页的猫咪](../public/workshop/printmark.webp)由项目单独建模和渲染，按 MIT 发布，仅用作插图，不计入 9 件可选模型。

国际象棋三件组采用 [0x3b29 的 3D-Printable-Chess](https://github.com/0x3b29/3D-Printable-Chess/tree/cf2d27287d7241051c0fed786f7dba015f3891ca/Pieces)，按照 [CC0-1.0](https://github.com/0x3b29/3D-Printable-Chess/blob/cf2d27287d7241051c0fed786f7dba015f3891ca/LICENSE) 使用。将马、王、象重新排布，并连接象的底座。三枚棋子分别是独立几何体。

## MakerWorld 精选链接

[精选目录](../src/workshop/makerworld.mjs)提供中国站 6 条、国际站 8 条人工收集的链接。本站不镜像作品、登录状态或实时目录，也不代为下载。作品可用性和许可以作者原页为准，项目的 MIT 许可不覆盖这些作品。

| 站点 | 详情页 | 链接出处 | 选用前核对 |
| --- | --- | --- | --- |
| 中国 | [叠放收纳盒](https://makerworld.com.cn/zh/models/1018417-ji-jie-feng-ge-shou-na-he-ke-dui-die) | [少数派实测](https://sspai.com/post/105458) | 先试单层再配套 |
| 中国 | [小物分类筐](https://makerworld.com.cn/zh/models/1504594-buckets-ke-dui-die-shou-na-he-wu-xu-zhi-cheng) | [少数派实测](https://sspai.com/post/105458) | 按抽屉内宽选尺寸 |
| 中国 | [滑盖卡片盒](https://makerworld.com.cn/zh/models/631847-dai-hua-gai-de-da-qia-pian-he) | [少数派实测](https://sspai.com/post/105458) | 核卡片包边和滑动余量 |
| 中国 | [便携手机架](https://makerworld.com.cn/zh/models/434473#profileId-349851) | [哔哩哔哩演示](https://www.bilibili.com/video/BV1xxYxeoE12/) | 含手机壳厚度 |
| 中国 | [双折手机架](https://makerworld.com.cn/zh/models/2658129-zhe-die-shou-ji-zhi-jia-2#profileId-3072255) | [公开作品索引关联作品](https://3dgo.app/models/makerworld/1562669) | 查转轴所需间隙 |
| 中国 | [重力挂钩](https://makerworld.com.cn/zh/models/1665400-jian-yue-zhong-li-gua-gou#profileId-1828503) | [公开作品索引关联作品](https://3dgo.app/models/makerworld/2593511) | 仅作轻物试装，无承重承诺 |
| 国际 | [耗材测试方块](https://makerworld.com/en/models/1275532-filament-calibration-cube-20x20x20mm) | [Cults 交叉发布](https://cults3d.com/en/3d-model/tool/filament-calibration-cube-20x20x20mm) | 比较表面和尺寸 |
| 国际 | [存储卡与 U 盘座](https://makerworld.com/en/models/1714008-sd-card-usb-stick-holder) | [Adafruit 报道，署名 MakerDennis](https://blog.adafruit.com/?p=657963) | 先量接口外壳 |
| 国际 | [桌面阶梯架](https://makerworld.com/en/models/1387016-stair-step-shelf) | [Adafruit 报道，署名 bzioo](https://blog.adafruit.com/?p=630868) | 核对每层搁置深度 |
| 国际 | [洞洞板笔筒](https://makerworld.com/en/models/2368750-pegboard-pencil-holder) | [Adafruit 报道，署名 user_3950642260](https://blog.adafruit.com/2026/02/19/pegboard-pencil-holder-3dthursday-3dprinting/) | 先量孔距与板厚 |
| 国际 | [多尺寸封袋夹](https://makerworld.com/en/models/692002) | [Adafruit 报道，署名 MatthewGhost](https://blog.adafruit.com/2025/02/06/bag-clip-multiple-sizes-3dthursday-3dprinting/) | 核对夹口厚度 |
| 国际 | [零食袋封口夹](https://makerworld.com/en/models/809931-crunch-saver-clip-the-ultimate-food-clip) | [Adafruit 报道，署名 Rob_the_giant](https://blog.adafruit.com/2026/10/29/crunch-saver-clip-3dthursday-3dprinting/) | 仅夹外包装 |
| 国际 | [折叠手机座](https://makerworld.com/en/models/1087279-small-smartphone-stand-print-in-place-design#profileId-1969996) | [mgm86 的发布页](https://www.patreon.com/mgm86/posts/model-update-177914020) | 检查转轴间隙 |
| 国际 | [线材定位夹](https://makerworld.com/en/models/1005415-soldering-cable-holder-print-in-place) | [Adafruit 报道](https://blog.adafruit.com/?p=657581) | 先核线径，远离热源 |
