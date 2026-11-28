'use strict';

// 补充题库：按常见使用路径覆盖界面、实例、安装、Mod、整合包、联机、账户、AI、排错、数据和性能。
// 只扩充问法，答案保持可执行。

const EXTRA_TOPICS = [
  {
    patterns: ['首页怎么看', '首页有什么用', '新闻在哪里', '资源中心在哪', '皮肤工坊在哪', '实验室在哪', '设置怎么搜索', '命令面板怎么打开'],
    answer: '启动器界面：\n\n- 首页：最近实例和快捷入口\n- 新闻：版本与活动\n- 资源中心：整合包和 Mod\n- 皮肤工坊：皮肤预览与上传\n- 实验室：冲突扫描、服务器包导出、投稿\n- 设置：账号、Java、内存、更新\n- 顶部搜索或 Ctrl+K：命令面板\n- 设置页搜索框：直接定位设置项',
    actions: [{ type: 'open-page', page: 'home' }],
  },
  {
    patterns: ['实例重命名', '实例改名', '删除实例', '复制实例', '实例目录在哪', '导出实例', '实例备份', '实例崩溃报告'],
    answer: '实例管理：\n\n- 重命名：实例管理 → 设置 → 名称\n- 删除：实例管理 → 删除，会删除该实例目录\n- 复制：新建实例后复制 mods、config、saves\n- 打开目录：实例管理 → 打开文件夹\n- 导出：实例管理 → 导出实例，生成 zip\n- 备份：实例管理 → 备份实例\n- 崩溃报告：实例管理 → 崩溃报告\n\n删除和恢复前先关闭游戏。',
    actions: [{ type: 'open-page', page: 'versions' }],
  },
  {
    patterns: ['安装原版', '安装fabric', '安装forge', '安装neoforge', '版本库怎么用', '下载源怎么选', '版本安装失败', '自动安装java'],
    answer: '安装版本：\n\n1. 游戏库 → 下载游戏\n2. 选择 Minecraft 版本\n3. 选择加载器：原版 / Fabric / Forge / NeoForge\n4. 选择下载源：BMCLAPI 或 Mojang 官方\n5. 等待安装完成\n\nJava 可在设置 → 游戏与性能里自动安装 Java 21。安装失败先看网络、磁盘空间和杀毒软件拦截。',
    actions: [{ type: 'open-page', page: 'versions' }],
  },
  {
    patterns: ['启用mod', '禁用mod', '删除mod', '更新mod', 'mod冲突扫描', '缺少前置mod', '客户端mod', '资源包光影'],
    answer: 'Mod 管理：\n\n- 启用/禁用：实例管理 → Mods，点开关\n- 删除：Mods → 删除\n- 更新：Mods → 检查更新\n- 冲突扫描：实验室 → 选择实例 → 开始扫描\n- 缺少前置：按提示安装对应前置，注意游戏版本和加载器\n- 客户端 Mod：只影响画面和按键，服务端通常不需要\n- 资源包/光影：实例管理 → 资源包 / 光影',
    actions: [{ type: 'open-mods' }],
  },
  {
    patterns: ['拖入整合包', '安装mrpack', 'curseforge整合包', '导出服务器包', '更新整合包', '删除整合包', '整合包导入失败', '整合包内存'],
    answer: '整合包：\n\n- 拖入安装：游戏库拖入 .mrpack 或含 modrinth.index.json 的 .zip\n- CurseForge：支持 manifest.json 的实例包\n- 服务器包：实验室 → 拖入客户端整合包 → 导出\n- 更新：实例管理 → 更新整合包\n- 删除：删除实例即可\n- 导入失败：先确认压缩包结构，再查看具体错误\n- 内存：大型整合包建议 6–8GB',
    actions: [{ type: 'open-page', page: 'versions' }],
  },
  {
    patterns: ['怎么开房', '怎么加入房间', '房间号怎么看', '隧道失败', '联机mod同步', '联机端口', '联机防火墙', '房主掉线'],
    answer: '联机：\n\n1. 双方下载联机组件\n2. 房主选实例 → 一键开房\n3. 把完整房间号发给朋友\n4. 朋友输入房间号加入\n\n隧道失败先重开房间；端口被占用会自动换端口；Windows 防火墙要允许 TYCL；Mod 必须一致。房主掉线后房间会关闭，需要重新开房。',
    actions: [{ type: 'open-page', page: 'multiplayer' }],
  },
  {
    patterns: ['微软登录', '离线账户', '切换账户', '上传皮肤', '皮肤尺寸', '披风', '正版验证', '账户失效'],
    answer: '账户与皮肤：\n\n- 微软登录：设置 → 账户 → 登录\n- 离线账户：只在本机使用，不能进正版服务器\n- 切换账户：设置 → 账户\n- 上传皮肤：皮肤工坊 → 上传 PNG\n- 尺寸：64×64 或 64×32\n- 披风：需要正版账户和对应权限\n- 账户失效：重新登录 Microsoft 账户',
    actions: [{ type: 'open-page', page: 'skins' }],
  },
  {
    patterns: ['本地模型怎么用', 'api key怎么填', '知识库怎么更新', 'ai联网吗', '设置项搜索', '更新通道', '恢复上一版本', '低内存模式'],
    answer: 'AI 与设置：\n\n- 本地模型：设置 → AI 助手，填 Ollama 地址，默认 http://127.0.0.1:11434/v1\n- API Key：只保存在本机，不上传\n- 知识库：内置问答库优先，未命中再走模型\n- 联网：AI 请求会访问你配置的服务\n- 设置搜索：设置页顶部搜索框，点击结果会定位并高亮\n- 更新通道：稳定版 / 测试版\n- 恢复上一版本：设置 → 更新 → 恢复上一版本\n- 低内存模式：设置 → 游戏与性能，重启生效',
    actions: [{ type: 'open-page', page: 'settings' }],
  },
  {
    patterns: ['outofmemoryerror', 'unsupportedclassversionerror', 'modresolutionexception', 'nosuchmethoderror', '显卡驱动', '杀毒误报', '启动白屏', '日志在哪'],
    answer: '常见错误：\n\n- OutOfMemoryError：降低内存或减少 Mod\n- UnsupportedClassVersionError：Java 版本不对\n- ModResolutionException：缺少前置或版本不匹配\n- NoSuchMethodError：Mod 与游戏/加载器版本不匹配\n- 显卡驱动：更新驱动，必要时关闭光影\n- 杀毒误报：把 TYCL 目录加入白名单\n- 白屏：删除 GPU 缓存或关闭硬件加速\n- 日志：%APPDATA%\\TYCL\\crash.log 和实例 latest.log',
    actions: [{ type: 'diagnostics' }],
  },
  {
    patterns: ['怎么备份存档', '存档在哪', '删除实例会删存档吗', '配置怎么迁移', '换电脑迁移', '更新失败回滚', '隐私数据'],
    answer: '数据与安全：\n\n- 备份存档：实例管理 → 世界 → 备份\n- 存档位置：实例目录/saves\n- 删除实例会删除该实例目录，包括存档\n- 迁移：导出实例 zip，在新电脑导入\n- 换电脑：复制整个实例目录或导出包\n- 更新失败：设置 → 恢复上一版本\n- 隐私：账号令牌和 API Key 只保存在本机',
    actions: [],
  },
  {
    patterns: ['内存给多少', 'fps太低', 'sodium怎么装', '渲染距离', '启动太慢', '轻量界面', '低内存模式有什么用', '多实例卡'],
    answer: '性能优化：\n\n- 内存：4GB 物理内存给 2GB，8GB 给 4GB，16GB 给 6–8GB\n- FPS：Fabric + Sodium + Lithium，关闭光影\n- Sodium：从资源中心安装对应版本\n- 渲染距离：6–8 区块，模拟距离 4–6\n- 启动慢：减少实例数量，关闭后台程序\n- 轻量界面：设置 → 游戏与性能\n- 低内存模式：关闭硬件加速，重启生效\n- 多实例：不要同时运行多个大型整合包',
    actions: [{ type: 'open-page', page: 'settings' }],
  },
];

module.exports = { EXTRA_TOPICS };
