// Handle links locally. Never fetch, embed or proxy a visitor's URL.
// Validate the supplied authority and path before any URL normalization so
// explicit ports, credentials and traversal cannot disappear while parsing.
const modelLink =
  /^https:\/\/(?:www\.)?(makerworld\.com(?:\.cn)?)\/((?:[a-z]{2}(?:-[a-z]{2})?\/)?models\/([1-9]\d{0,17})(?:-([^/?#]+))?)\/?(\?[^#]*)?(?:#(.*))?$/i

function cleanTitle(title, modelId) {
  const text = typeof title === 'string' ? title.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').trim() : ''
  if (
    /(?:https?:\/\/|otpauth:|bearer\s+|password|api[_ -]?key|token|secret|cookie|authorization|密码|验证码|邀请码|密钥|sk-[\w-]{16})/i.test(
      text,
    )
  )
    return 'MakerWorld #' + modelId
  return text ? Array.from(text).slice(0, 80).join('') : 'MakerWorld #' + modelId
}

export function parseMakerLink(input, title) {
  if (typeof input !== 'string' || input.length > 2048 || /[\p{Cc}\\]/u.test(input)) return null
  const match = modelLink.exec(input.trim())
  if (!match) return null
  const [, host, path, modelId, slug, query, hash] = match
  if (slug) {
    try {
      const decoded = decodeURIComponent(slug)
      if (!/^[\p{L}\p{M}\p{N}_.~-]+$/u.test(decoded)) return null
    } catch {
      return null
    }
  }
  const region = host.toLowerCase().endsWith('.cn') ? 'cn' : 'global'
  const profiles = new URLSearchParams(query).getAll('profileId')
  // Some Bambu video descriptions append tracking after the profile fragment.
  if (hash?.startsWith('profileId-'))
    profiles.push(hash.slice('profileId-'.length).replace(/\?from=[a-z0-9_-]+$/i, ''))
  if (profiles.some((value) => !/^[1-9]\d{0,17}$/.test(value)) || new Set(profiles).size > 1) return null
  const profileId = profiles[0] ?? null
  const url = new URL('https://' + host + '/' + path)
  if (profileId) url.hash = 'profileId-' + profileId
  if (url.href.length > 2048) return null
  return {
    id: ['mw', region, modelId, profileId].filter(Boolean).join('-'),
    title: cleanTitle(title, modelId),
    url: url.href,
    region,
    modelId,
    profileId,
    category: '我的链接',
    description: '请在原站核对文件、打印配置和作者许可。',
  }
}

export function makerSearch(query, region = 'cn') {
  const base = region === 'global' ? 'https://makerworld.com/en' : 'https://makerworld.com.cn/zh'
  const keyword = typeof query === 'string' ? query.trim().slice(0, 256).toWellFormed() : ''
  return base + '/search/models?keyword=' + encodeURIComponent(keyword)
}

const normalized = (value) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/h\s*[三3]\s*c/g, 'h3c')
    .replace(/maker\s*worl?d\b/g, 'makerworld')
    .replace(/(?<=\d)\s*[x×*乘]\s*(?=\d)/g, '×')
    .replaceAll('手機', '手机')
    .replaceAll('折疊', '折叠')
    .replaceAll('折叠式', '折叠')
    .replaceAll('國區', '国区')
    .replaceAll('國際', '国际')
    .replaceAll('中國', '中国')
    .replaceAll('標籤', '标签')
    .replaceAll('理線', '理线')
    .replaceAll('收納', '收纳')
    .replaceAll('校準', '校准')

// Common object names apply to the local catalog and user bookmarks too.
const aliases = [
  [/手机支?架|手机座|手机托|手机底座/, '手机支架 手机架 手机座 手机底座 phone stand smartphone holder'],
  [/理线|走线|束线/, '理线 理线器 数据线 线缆 cable cord organizer'],
  [/笔筒/, '笔筒 笔架 pencil pen holder'],
  [/花器|花瓶/, '花器 花瓶 vase'],
  [/花盆/, '花盆 planter flower pot'],
  [/试片|测试方块/, '试片 试打 校准 calibration test'],
  [/标签|标牌/, '标签 标牌 label tag'],
  [/夹$/, '夹子 clip'],
]

export function matchesModel(item, query = '') {
  const words = normalized(query)
    .replace(
      /(makerworld|h3c|中国站|国际站|国区|国服|海外站|国内站|叠色|混色|折叠|校准|桌面|标签|螺丝|m4)/g,
      ' $1 ',
    )
    .trim()
    .split(/[\s，,、]+/)
    .filter(Boolean)
  if (!words.length) return true
  const region =
    item.region === 'cn'
      ? '中国站 国区 国服 国内站 cn'
      : item.region === 'global'
        ? '国际站 海外站 global'
        : ''
  const title = normalized(item.title || '')
  const fields = [
    title,
    item.category,
    item.category === 'H3C 展示' ? '官方案例 拓竹专区' : '',
    item.description,
    item.author,
    item.material,
    item.keywords,
    item.modelId,
    item.profileId,
    item.url,
    item.dimensions?.join('×'),
    region,
    ...aliases.filter(([pattern]) => pattern.test(title)).map(([, names]) => names),
  ]
    .filter(Boolean)
    .map((field) => normalized(field).replace(/\s+/g, ''))
  return words.every((word) => {
    if (word === 'makerworld') return Boolean(region)
    if (word === 'cn' || word === 'global') return word === item.region
    if (/^#\d+$/.test(word)) return word.slice(1) === item.modelId
    const profile = /^#?profileid[-=](\d+)$/.exec(word)
    if (profile) return profile[1] === item.profileId
    return fields.some((field) => field.includes(word))
  })
}

// Sources establish the published link, not availability, compatibility or
// permission to redistribute files. Preserve original region and profile IDs.
const showcase = 'https://bambulab.cn/zh-cn/h3c/showcase'
export const makerModels = [
  [
    'https://makerworld.com.cn/zh/models/3210394-die-se-hua-ban-xiang-kuang',
    '叠色花瓣相框',
    'H3C 展示',
    '花瓣用 CMYKW 叠色，另需木质 PLA 和水溶 PVA 支撑。',
    showcase,
    'H3C 拓竹官方 多头 调色盘 palette 混色 多色 相片 相框 picture photo frame 花朵 蜂鸟',
    'Zoe',
  ],
  [
    'https://makerworld.com.cn/zh/models/144592#profileId-51440',
    '耗材色卡册',
    '耗材',
    '先量手头的色卡，再决定印几页内芯。',
    'https://www.bilibili.com/video/BV1DH4y1F7Gk/',
    '色卡宝典 样片 调色 材料 swatch book filament samples',
    '三十而肥 · 30 3D Print',
  ],
  [
    'https://makerworld.com/en/models/3656823-cmyacht-cmykw-test-print#profileId-4196555',
    'CMYacht 叠色测试船',
    '校准',
    '看船舱的双色配比和栏杆的灰阶。保留原始 3MF 配色。',
    'https://www.reddit.com/r/3dprinter/comments/1y1x7yu/i_couldnt_find_a_good_cmyk_test_print_so_i/',
    'H3C 调色盘 多色 混色 CMYKW 配色 小船 游艇 palette color mixing test',
  ],
  [
    'https://makerworld.com.cn/zh/models/434473#profileId-349851',
    '便携手机架',
    '支架',
    '按带壳厚度检查托槽，再试折叠和横放。',
    'https://www.bilibili.com/video/BV1xxYxeoE12/',
    '手机支架 手机座 折叠 平板 iPhone Mate iPad portable folding phone stand',
  ],
  [
    'https://makerworld.com.cn/zh/models/894013#profileId-893624',
    '数据线理线盒 2',
    '理线',
    '第二版调整了接头固定方式。先量最宽的插头和线径。',
    'https://3dgo.app/models/makerworld/1076226',
    '线缆收纳 数据线收纳 充电线 理线器 cable organizer cord management',
    '哈根达斯',
  ],
  [
    'https://makerworld.com/en/models/22224#profileId-20163',
    '圆销与方销公差试片',
    '校准',
    '比较 0.05 到 0.25 mm 的单边间隙。保持原尺寸打印。',
    'https://3dgo.app/models/makerworld/22213',
    '尺寸 精度 试打 校准件 组装 配合 公差测试 tolerance clearance fit test 新手',
    'kvnper',
  ],
  [
    'https://makerworld.com/en/models/639266-bambu-lab-filament-swatch-with-12x22r2-label#profileId-565048',
    '标签槽色卡',
    '耗材',
    '标签位为 12 × 22 mm，先用纸样核对圆角和贴合度。',
    'https://github.com/FelixSelter/3D-Filament-Label-Generator',
    '耗材 颜色 样片 拓竹 swatch label filament 新手',
  ],
  [
    'https://makerworld.com/en/models/3623323-miniature-succulent-model-h3c-p3c-mixed-color-prin#profileId-4153900',
    '五色迷你多肉',
    '桌面',
    '先挑一盆，在切片软件里核对五种颜色与支撑分配。',
    'https://www.reddit.com/r/BambuLab/comments/1yl3rk2/i_can_finally_have_plants_in_my_room_that_i_cant/',
    'H3C P3C CMYKW 调色盘 叠色 混色 多色 配色 盆栽 植物 摆件 palette succulent plant',
  ],
  [
    'https://makerworld.com.cn/zh/models/3197858-ji-jie-shuang-ji-sha',
    '机甲锤头鲨',
    'H3C 展示',
    '摆动靠减速齿轮和电机套件。先按原作核轴孔与五金。',
    showcase,
    'H3C 拓竹官方 多头 双髻鲨 机械鲨鱼 装配 玩具 hammerhead shark motor gears',
    'Kiva',
  ],
  [
    'https://makerworld.com.cn/zh/models/1604106-hboxzhuo-mian-dui-die-shou-na-he-hbox-desktop-stac#profileId-1754677',
    'HBOX 标签抽屉',
    '收纳',
    '先打一层试滑轨与卡扣，磁吸方案另核磁铁尺寸。',
    'https://www.bilibili.com/video/BV14KWFzQE3E/',
    '抽屉盒 堆叠收纳盒 桌面 磁吸 标签 叠放 多色 模块化 drawer stack bin',
  ],
  [
    'https://makerworld.com/en/models/1714008-sd-card-usb-stick-holder',
    '存储卡与 U 盘座',
    '桌面',
    '先量 U 盘外壳宽度和卡片厚度，再试相邻插槽。',
    'https://blog.adafruit.com/2026/05/28/sd-card-usb-stick-holder-3dprinting-3dthursday/',
    '读卡 SD卡 记忆卡 储存卡 USB flash drive SD card holder',
    'MakerDennis',
  ],
  [
    'https://makerworld.com/en/models/3198355-filament-dry-box-hinged-label-storage-box-v3#profileId-3619121',
    '干燥箱标签收纳盒 V3',
    '耗材',
    '收纳可换标签。先核对手头标签的宽度和铰链规格。',
    'https://3dgo.app/models/makerworld/3176213',
    '料箱 干燥盒 标签盒 耗材标识 filament dry box hinged label',
    'Ghorne13',
  ],
  [
    'https://makerworld.com.cn/zh/models/1018417-ji-jie-feng-ge-shou-na-he-ke-dui-die',
    '叠放收纳盒',
    '收纳',
    '先打一只量卡槽，再决定叠放层数。',
    'https://sspai.com/post/105458',
    '机械风格 桌面 堆叠盒 单色 新手 stackable storage box',
  ],
  [
    'https://makerworld.com.cn/zh/models/1504594-buckets-ke-dui-die-shou-na-he-wu-xu-zhi-cheng',
    '小物分类筐',
    '收纳',
    '窄身斜口适合角落，叠放时留出取物空间。',
    'https://sspai.com/post/105458',
    '零件盒 斜口收纳盒 堆叠 叠放 buckets stackable bin',
  ],
  [
    'https://makerworld.com.cn/zh/models/631847-dai-hua-gai-de-da-qia-pian-he',
    '滑盖卡片盒',
    '收纳',
    '按整叠带套卡片的尺寸核对内腔和滑盖余量。',
    'https://sspai.com/post/105458',
    '桌游 卡牌盒 塔罗牌 纸牌 sliding lid card case',
  ],
  [
    'https://makerworld.com.cn/zh/models/2658129-zhe-die-shou-ji-zhi-jia-2#profileId-3072255',
    '折叠手机架 2',
    '支架',
    '第二版取消插销，先按原尺寸试转轴间隙。',
    'https://3dgo.app/models/makerworld/1562669',
    '双折手机架 手机座 手机支架 一体打印 折叠手机支架 folding phone stand print in place',
    '核桃',
  ],
  [
    'https://makerworld.com.cn/zh/models/1665400-jian-yue-zhong-li-gua-gou#profileId-1828503',
    '重力挂钩',
    '家居',
    '只作轻物试装，先核对安装面。',
    'https://3dgo.app/models/makerworld/2593511',
    '衣帽钩 挂架 hook gravity',
    'user_148737083',
  ],
  [
    'https://makerworld.com/en/models/1275532-filament-calibration-cube-20x20x20mm',
    '耗材测试方块',
    '校准',
    '原尺寸为 20 mm 立方体。冷却后分别量三轴。',
    'https://cults3d.com/en/3d-model/tool/filament-calibration-cube-20x20x20mm',
    '新手 试打 方块 校准件 精度测试 XYZ filament calibration cube 20×20×20',
    'TinStudio',
  ],
  [
    'https://makerworld.com/en/models/1387016-stair-step-shelf',
    '桌面阶梯架',
    '桌面',
    '按最深的摆件底座核对每级台面。',
    'https://blog.adafruit.com/2025/05/15/stair-step-shelf-3dthursday-3dprinting/',
    '展示架 陈列架 手办 台阶 阶梯展示架 shelf rack stair step display',
    'bzioo',
  ],
  [
    'https://makerworld.com/en/models/2368750-pegboard-pencil-holder',
    '洞洞板笔筒',
    '桌面',
    '先核孔距和背板厚度，再试两处挂点。',
    'https://blog.adafruit.com/2026/02/19/pegboard-pencil-holder-3dthursday-3dprinting/',
    '笔架 文具 收纳 pegboard pencil holder',
    'user_3950642260',
  ],
  [
    'https://makerworld.com/en/models/692002',
    '多尺寸封袋夹',
    '家居',
    '先按袋口折叠后的宽度和厚度选型。',
    'https://blog.adafruit.com/2025/02/06/bag-clip-multiple-sizes-3dthursday-3dprinting/',
    '封口夹 零食夹 密封夹 bag clip seal',
    'MatthewGhost',
  ],
  [
    'https://makerworld.com/en/models/809931-crunch-saver-clip-the-ultimate-food-clip',
    '零食袋封口夹',
    '家居',
    '滑入式夹口，选单色或四色版本。仅夹外包装。',
    'https://blog.adafruit.com/2026/10/29/crunch-saver-clip-3dthursday-3dprinting/',
    '封袋夹 密封夹 多色 food bag clip snack crunch saver',
    'Rob_the_giant',
  ],
  [
    'https://makerworld.com/en/models/1087279-small-smartphone-stand-print-in-place-design#profileId-1969996',
    '折叠手机座',
    '支架',
    '一体打印，先检查转轴是否粘连。',
    'https://www.patreon.com/mgm86/posts/model-update-177914020',
    '手机架 手机支架 折叠手机支架 folding phone stand print in place',
    'mgm86',
  ],
  [
    'https://makerworld.com/en/models/1005415-soldering-cable-holder-print-in-place',
    '线材定位夹',
    '工具',
    '先用配套试片检查夹口间隙。让塑料夹远离热源。',
    'https://blog.adafruit.com/?p=657581',
    '焊接夹 夹线器 线夹 线缆 理线 soldering cable holder wire',
    'Robotobi',
  ],
  [
    'https://makerworld.com.cn/zh/models/3201189-sveins-ridgeline-gather-bag-ji-xian-shu-sheng-bao',
    '脊线束绳包',
    'H3C 展示',
    '包身用 TPU 75A，包底用 90A。先核对两种软料的进料路径。',
    showcase,
    'H3C 拓竹官方 多头 抽绳包 挎包 双料 多色 软料 ridgeline gather bag',
    'riccky.svg',
  ],
  [
    'https://makerworld.com.cn/zh/models/3196794-dan-tiao-mei-bounceberry-x-shuang-cai-liao-da-yin',
    'X 弹力莓运动鞋',
    'H3C 展示',
    '鞋面用 TPU 75A，中底另需高回弹材料。先核对尺码和用料。',
    showcase,
    'H3C 拓竹官方 多头 跑鞋 鞋子 软料 双料 bounceberry shoes sneakers',
    'Cloudberry',
  ],
  [
    'https://makerworld.com.cn/zh/models/3187707-jiao-lian-deng',
    '铰链灯',
    'H3C 展示',
    '齿轮用 0.2 mm 喷嘴，柔性夹层另走 TPU 75A 专用头。',
    showcase,
    'H3C 拓竹官方 多头 台灯 桌面灯 关节灯 齿轮 软料 hinge desk lamp',
    'Wuguigui',
  ],
  [
    'https://makerworld.com.cn/zh/models/3177416-chuang-ke-wan-biao',
    '创客腕表',
    'H3C 展示',
    '需 0.2 和 0.4 mm 喷嘴、碳纤料及 TPU 75A 专用头。机芯另配。',
    showcase,
    'H3C 拓竹官方 多头 手表 表盘 表壳 表带 watch maker kit 组装 软料',
    'MakerWorld',
  ],
  [
    'https://makerworld.com.cn/zh/models/3197779-shuang-ji-fang-sheng-ji-jie-long-xiong-xiang',
    '霜脊机械龙胸像',
    'H3C 展示',
    'PLA 骨架、90A 球关节与 75A 韧带分工，先核原作结构和配料。',
    showcase,
    'H3C 拓竹官方 多头 霜脊仿生机械龙 仿生龙 摆件 TPU75A TPU90A 软料 dragon bust 多材料',
    'Yikisue',
  ],
  [
    'https://makerworld.com/en/models/3700564-chroma-pen-holder-60-colours-from-five-spools#profileId-4252019',
    'Chroma 叠色笔筒',
    '桌面',
    '先核对原作的五卷配色和色序，几何导入不会保留叠色方案。',
    'https://3dgo.app/models/makerworld/3700571',
    'CMYKW H3C P3C 叠色 混色 多色 调色盘 pen holder palette',
  ],
  [
    'https://makerworld.com.cn/zh/models/270868#profileId-209747',
    '龙鳞柔性面料',
    '玩具',
    '柔性来自活动连接。先试一片，检查首层是否粘连。',
    'https://www.bilibili.com/video/BV1Py411q7BS/',
    '关节 锁子甲 链甲 鳞片 面料 编织 chainmail dragon scales fabric',
    'Konrad',
  ],
  [
    'https://makerworld.com.cn/zh/models/330185#profileId-255288',
    'iPhone 链甲手机壳',
    '数码',
    '先核手机型号、镜头开孔和按键位置，再试活动间隙。',
    'https://www.bilibili.com/video/BV1Py411q7BS/',
    '苹果 保护壳 锁子甲 链甲 flexible phone case chain mail',
    'kisik20',
  ],
  [
    'https://makerworld.com.cn/zh/models/598525#profileId-531351',
    'Mac mini 顶部开机键',
    '数码',
    '适配 M4 外形。先试按键行程，给底部散热口留空。',
    'https://www.bilibili.com/video/BV1FHDSY6Eoq/',
    '苹果 开关 电源按钮 台式机 macmini m4 power button',
    'danielha2058',
  ],
  [
    'https://makerworld.com.cn/zh/models/745950-m4-mac-mini-ji-jia-zhuan-ye-ban-tao-zhuang-ji-pei#profileId-709073',
    'M4 Mac mini 机架',
    '数码',
    '框架另需 M3 螺丝和热熔螺母，核对层数再备料。',
    'https://3dgo.app/models/makerworld/2064011',
    '苹果 机柜 服务器 桌面 主机 组装 mini rack pro macmini homelab',
  ],
  [
    'https://makerworld.com.cn/zh/models/2235979',
    '米家挂灯旋钮底座',
    '支架',
    '斜座和转接件分开打印。先核遥控器的外径。',
    'https://sspai.com/post/106986',
    '屏幕挂灯 挂灯支架 旋钮支架 米家 小米 控制器 屏幕灯 knob stand light bar',
    'DecayQ',
  ],
  [
    'https://makerworld.com.cn/zh/models/2623670-fan-ye-shi-zhong-wai-ke-2-0#profileId-3026490',
    '翻页时钟外壳 2.0',
    '桌面',
    '需自备对应时钟，核外壳厚度和排线位置，别混用旧版件。',
    'https://3dgo.app/models/makerworld/2762730',
    '电子钟 桌面 时钟套件 装配 clock case flip clock',
    '谨浅',
  ],
  [
    'https://makerworld.com.cn/zh/models/564025#profileId-492000',
    '洞洞板走线配件',
    '理线',
    '核对孔距、板厚和线材弯曲半径。',
    'https://www.3dgo.app/models/makerworld/677139',
    '理线器 走线夹 理线夹 线缆 绕线 cable pegboard wire',
  ],
  [
    'https://makerworld.com/en/models/1944124-cable-clip-cable-organizer-multiple-sizes',
    '按压式理线夹',
    '理线',
    '按整束线的外径选型号，先试按两翼能否顺利开合。',
    'https://blog.adafruit.com/2026/03/26/cable-clip-cable-organizer-multiple-sizes-3dprinting-3dthursday/',
    '数据线 线缆 线夹 充电线 理线器 cable clip organizer cord 新手',
    'MatthewGhost',
  ],
  [
    'https://makerworld.com/en/models/760819-gridfinity-cable-organizer-box-5-slots',
    'Gridfinity 五槽理线盒',
    '理线',
    '占 2 × 3 格。按约 83 × 125 × 84 mm 的外形预留空间。',
    'https://blog.adafruit.com/2026/11/09/gridfinity-cable-organizer-box-5-slots-for-usb-usb-c-usb-a-chargers-3dthursday-3dprinting/',
    '充电线 数据线 收纳 数码 USB-C USB-A cable organizer box charger',
    'lukas_3d',
  ],
  [
    'https://makerworld.com/en/models/446624#profileId-353132',
    'Gridfinity 卡扣标签',
    '收纳',
    '与匹配的标签槽配套使用，先试一枚卡扣。',
    'https://github.com/ostat/gridfinity_extended_openscad/issues/20',
    '零件盒 插牌 铭牌 可换标签 cullenect swappable labels bin',
    'Cullen J Webb',
  ],
  [
    'https://makerworld.com.cn/zh/models/2250452-ke-wu-xian-dui-die-kuo-zhan-jian-yue-hao-cai-liao#profileId-2547582',
    '堆叠料盘收纳架',
    '耗材',
    '按料盘外径与宽度选规格，先试一层的稳定性。',
    'https://3dgo.app/models/makerworld/3183404',
    '线盘架 耗材架 放料架 料架 叠放 收纳 spool rack filament',
    '诸葛爱玩',
  ],
  [
    'https://makerworld.com.cn/zh/models/411814-cell-spool-winder#profileId-949357',
    '手摇倒盘器',
    '耗材',
    '核对收放两端的料盘规格。普通补充装不必先倒盘。',
    'https://www.bilibili.com/video/BV1YXLmzjEGU/',
    '绕线器 卷线器 复卷 转盘 换盘 理线 filament cell spool winder respooler',
  ],
  [
    'https://makerworld.com.cn/zh/models/446924#profileId-364687',
    '滑盖螺丝盒',
    '收纳',
    '按最长螺丝选格子，给滑盖留出抽拉空间。',
    'https://post.smzdm.com/p/agog6623/',
    '五金 收纳盒 零件盒 零件收纳盒 螺钉 screw parts organizer sliding lid',
  ],
  [
    'https://makerworld.com.cn/zh/models/166049#profileId-333636',
    '钻头收纳架',
    '工具',
    '先量钻柄直径，按实际间隙试一个孔。',
    'https://post.smzdm.com/p/agog6623/',
    '钻头架 工具架 收纳 五金 drill bit holder',
  ],
  [
    'https://makerworld.com.cn/zh/models/1969979-xin-ji-bi-da-jie-shi-hao-yong-de-zhuo-mian-la-ji-t#profileId-2191847',
    '桌下废料桶',
    '桌面',
    '量好桌边厚度与腿部空间，只装冷却后的废料。',
    'https://www.bilibili.com/video/BV1cUC9BaEBQ/',
    '垃圾桶 边角料 料屎 废料盒 支撑收集 under desk trash bin',
  ],
  [
    'https://makerworld.com.cn/zh/models/1823527-yi-jia-skadisdong-dong-ban-pei-jian-te-bie-gua-pei#profileId-2014847',
    'SKÅDIS 洞洞板配件',
    '工具',
    '先按板型选挂件，核实孔距和板厚再批量打印。',
    'https://www.bilibili.com/video/BV1cUC9BaEBQ/',
    '宜家 斯考迪斯 工具架 收纳 ikea skadis pegboard accessory',
  ],
  [
    'https://makerworld.com.cn/zh/models/1107546',
    '旋转翻页笔筒',
    '桌面',
    '图案单独打印，可以换面板或贴纸。先试一页转动。',
    'https://www.bilibili.com/video/BV1uYRiYbEqx/',
    '文具 收纳 装配 多色 翻页 笔架 pen pencil holder rotating',
    '大嗷嗷熊',
  ],
  [
    'https://makerworld.com.cn/zh/models/164936#profileId-81665',
    '螺旋小花瓶',
    '家居',
    '先核壁厚和瓶底。作干花摆件，不假定防漏。',
    'https://www.bilibili.com/video/BV1nU411S7bB/',
    '新手 花器 花盆 螺纹花瓶 vase spiral decor',
  ],
].map(([url, title, category, description, source, keywords, author]) => ({
  ...parseMakerLink(url, title),
  category,
  description,
  source,
  keywords,
  author,
}))

// Retain only explicit bookmarks and small IDs. Read back user-pasted links
// through the same parser, even if a browser extension altered saved storage.
const keyFor = (id) =>
  typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) ? 'printroom:workshop:v1:' + id : null
const ids = (value, limit) =>
  Array.isArray(value)
    ? [...new Set(value.filter((id) => typeof id === 'string' && /^[\w-]{1,96}$/.test(id)))].slice(0, limit)
    : []
function bookmarks(state) {
  const unique = new Map()
  if (Array.isArray(state?.links)) {
    for (const entry of state.links) {
      const item = parseMakerLink(entry?.url, entry?.title)
      if (item && !unique.has(item.id)) unique.set(item.id, item)
      if (unique.size >= 100) break
    }
  }
  return {
    favorites: ids(state?.favorites, 128),
    recent: ids(state?.recent, 30),
    links: [...unique.values()],
  }
}

const lifetime = 30 * 24 * 60 * 60 * 1000
function deviceCopy(key, options) {
  if (!key) return null
  try {
    const local = options.local ?? globalThis.localStorage
    const raw = local?.getItem(key)
    if (!raw || raw.length > 300000) return null
    const data = JSON.parse(raw)
    const now = options.now ?? Date.now()
    if (
      data?.owner !== key ||
      data.remember !== true ||
      !Number.isSafeInteger(data.savedAt) ||
      data.savedAt > now ||
      ![data.links, data.favorites, data.recent].every(Array.isArray)
    )
      return null
    if (now - data.savedAt >= lifetime) {
      local.removeItem(key)
      return null
    }
    return data
  } catch {
    return null
  }
}

export function remembersWorkshop(historyId, options = {}) {
  return Boolean(deviceCopy(keyFor(historyId), options))
}

export function loadWorkshop(historyId, options = {}) {
  const key = keyFor(historyId)
  const device = deviceCopy(key, options)
  if (device) return bookmarks(device)
  try {
    const raw = key && (options.session ?? globalThis.sessionStorage)?.getItem(key)
    if (raw && raw.length <= 300000) {
      const data = JSON.parse(raw)
      if (data?.owner === key) return bookmarks(data)
    }
  } catch {
    // Corrupt data and blocked storage must not prevent browsing.
  }
  return bookmarks()
}

function write(key, state, remember, options) {
  const { favorites, recent, links } = bookmarks(state)
  const clean = { owner: key, favorites, recent, links: links.map(({ url, title }) => ({ url, title })) }
  if (remember) {
    const local = options.local ?? globalThis.localStorage
    local.setItem(key, JSON.stringify({ ...clean, remember: true, savedAt: options.now ?? Date.now() }))
  } else {
    const session = options.session ?? globalThis.sessionStorage
    if (favorites.length || recent.length || links.length) session.setItem(key, JSON.stringify(clean))
    else session.removeItem(key)
  }
}

// Ordinary activity must never opt in, including a stale tab after opt-out.
export function saveWorkshop(historyId, state, remember = false, options = {}) {
  const key = keyFor(historyId)
  if (!key || remembersWorkshop(historyId, options) !== remember) return false
  try {
    write(key, state, remember, options)
    return true
  } catch {
    return false
  }
}

export function setWorkshopRetention(historyId, state, enabled, options = {}) {
  const key = keyFor(historyId)
  if (!key || typeof enabled !== 'boolean') return false
  try {
    if (!enabled) {
      // Forget the persistent copy even if session storage is unavailable.
      const local = options.local ?? globalThis.localStorage
      local.removeItem(key)
    }
    write(key, state, enabled, options)
    if (enabled) {
      const session = options.session ?? globalThis.sessionStorage
      session?.removeItem(key)
    }
    return true
  } catch {
    return false
  }
}

// Only merge actions for the account and retention mode that were visible
// when the user acted. Never publish another tab's session-only library.
export function workshopStorageChanged(historyId, key) {
  return Boolean(keyFor(historyId)) && (key == null || key === keyFor(historyId))
}

const promote = (list, id, max) => [id, ...list.filter((key) => key !== id)].slice(0, max)

function workshopChange(library, action) {
  const { type, id } = action
  const { links, favorites, recent } = library
  const known = makerModels.some((m) => m.id === id)
  const saved = links.some((m) => m.id === id)
  if (type === 'clear') return { library: { ...library, recent: [] } }
  if (type === 'save') {
    const item = parseMakerLink(action.item?.url, action.item?.title)
    if (!item || item.id !== id) return { error: '请重新核对模型链接。' }
    if (links.length >= 100 && !saved) return { error: '已保存 100 条链接。请先移除不再需要的链接。' }
    return {
      library: {
        ...library,
        links: [item, ...links.filter((m) => m.id !== id)],
        recent: promote(recent, id, 30),
      },
    }
  }
  if (type === 'remove') {
    const without = (list) => list.filter((key) => key !== id)
    return {
      library: {
        links: links.filter((m) => m.id !== id),
        favorites: known ? favorites : without(favorites),
        recent: known ? recent : without(recent),
      },
    }
  }
  if (!id || (id.startsWith('mw-') && !known && !saved)) return { error: '链接未保存或已移除。请重新选择。' }
  if (type === 'visit')
    return { library: recent[0] === id ? library : { ...library, recent: promote(recent, id, 30) } }
  if (type !== 'star') return { error: '请重新选择作品。' }
  if (favorites.includes(id) === action.enabled) return { library }
  if (action.enabled && favorites.length >= 128) return { error: '已收藏 128 件作品。请先取消部分收藏。' }
  return {
    library: {
      ...library,
      favorites: action.enabled ? promote(favorites, id, 128) : favorites.filter((x) => x !== id),
    },
  }
}

// The entire read / apply / save step runs inside one per-account Web Lock
// on supporting browsers. Other browsers still read fresh data before edits.
export async function editWorkshop(historyId, snapshot, action, options = {}) {
  const { remember } = snapshot
  function run() {
    const active = remembersWorkshop(historyId, options)
    const current = active || active !== remember ? loadWorkshop(historyId, options) : snapshot.library
    const state = { library: current, remember: active, persisted: active || snapshot.persisted !== false }
    if (active !== remember) return { ...state, error: '保留设置已变化。请确认当前记录后重试。' }
    if (action.type === 'retain') {
      const ok = setWorkshopRetention(historyId, current, action.enabled, options)
      if (!ok)
        return {
          ...state,
          remember: remembersWorkshop(historyId, options),
          persisted: false,
          error: '无法更改保留设置，请检查浏览器的存储权限。',
        }
      return { ...state, remember: action.enabled, persisted: true }
    }
    const { library, error } = workshopChange(current, action)
    if (error || library === current) return { ...state, error }
    const persisted = saveWorkshop(historyId, library, remember, options)
    if (!persisted && remember)
      return { ...state, error: '未能保存更改。请检查设备存储空间或保留设置后重试。' }
    return { ...state, library, persisted }
  }
  if (remember || action.type === 'retain') {
    const key = keyFor(historyId)
    let started = false
    try {
      const locks = options.locks ?? globalThis.navigator?.locks
      if (key && locks?.request)
        return await locks.request(key, () => {
          started = true
          return run()
        })
    } catch (error) {
      if (started) throw error
      // Web Locks may be unavailable in an embedded or restricted context.
    }
  }
  return run()
}

// Preserve one handoff across a tab reload. No local file, free-text query,
// license declaration or confirmation is retained. Require an existing recent
// entry, so clearing history or removing a link also invalidates the handoff.
export function pendingMaker(historyId, recent, options = {}) {
  const key = keyFor(historyId)
  if (!key) return null
  try {
    const id = (options.session ?? globalThis.sessionStorage).getItem(key + ':pending')
    return id?.startsWith('mw-') && recent.includes(id) ? id : null
  } catch {
    return null
  }
}

export function setPendingMaker(historyId, item, options = {}) {
  const key = keyFor(historyId)
  if (!key) return
  try {
    const session = options.session ?? globalThis.sessionStorage
    if (!item) session.removeItem(key + ':pending')
    else if (parseMakerLink(item.url)?.id === item.id) session.setItem(key + ':pending', item.id)
  } catch {
    // Browsing and file selection still work in memory.
  }
}

// A receipt is a local note made by the person importing the file. The name,
// model link and manually entered terms stay off the queue and out of chat.
export function sourceRecord(item, file, note) {
  const source = parseMakerLink(item.url, item.title)
  if (!source || source.id !== item.id) throw Error('请重新核对模型链接。')
  const text = (value) =>
    String(value || '')
      .replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ')
      .trim()
  return [
    'MakerWorld · 作品来源记录',
    source.title,
    source.url,
    '作者  ' + (text(item.author) || '请在原作页核对'),
    '文件  ' + text(file.name),
    '许可备注  ' + (text(note).slice(0, 300) || '未填写'),
    '',
    '仅供个人留档。作品、作者、许可、文件对应关系均需自行核对，授权以原作页为准。',
  ].join('\n')
}
