'use strict';

// 6500 条问答库的补充主题：只扩展问法和覆盖范围，答案保持可执行。
const EXTRA_TOPICS_2 = [
  {
    patterns: ['微软账号登录', 'xbox登录失败', '设备码登录', '离线账号改名', '皮肤不显示'],
    answer: '账户问题：\n\n- 微软登录：设置 → 账户 → Microsoft 登录，按浏览器提示完成\n- Xbox 登录失败：检查系统时间、网络和 Microsoft 服务状态\n- 设备码登录：复制弹窗里的代码，在 microsoft.com/link 输入\n- 离线账号：设置 → 账户 → 离线账户，改名后重启启动器\n- 皮肤不显示：确认正版账户、皮肤为 64×64 或 64×32 PNG，并重新上传',
    actions: [{ type: 'open-page', page: 'settings' }],
  },
  {
    patterns: ['启动器白屏', '启动器安装失败', '卸载残留', 'TYCL数据目录', '更新卡住'],
    answer: '启动器本身：\n\n- 白屏：关闭硬件加速或删除 GPU 缓存后重启\n- 安装失败：检查磁盘空间、杀毒软件拦截和安装包完整性\n- 卸载残留：使用 TYCL-Cleanup.exe 清理账户、设置、实例和注册表\n- 数据目录：%APPDATA%\\TYCL\n- 更新卡住：设置 → 更新 → 检查更新，网络不通时切换更新通道',
    actions: [{ type: 'open-page', page: 'settings' }],
  },
  {
    patterns: ['java环境变量', '32位java', 'java路径', '自动下载java', 'java内存参数'],
    answer: 'Java：\n\n- 环境变量：一般不需要手动配置，启动器会自动寻找\n- 32 位 Java：只能分配约 1.5 GB 内存，不推荐\n- Java 路径：设置 → Java，选择 java.exe 或 JDK 目录\n- 自动下载：缺少对应版本时启动器会提示下载\n- 内存参数：由启动器根据分配内存生成，不建议手写 -Xmx',
    actions: [{ type: 'open-page', page: 'settings' }],
  },
  {
    patterns: ['exit code -1', '0xc0000005', 'opengl错误', '显卡驱动崩溃', '安全软件拦截'],
    answer: '崩溃排查：\n\n- exit code -1：先看实例 latest.log 和 crash-report\n- 0xc0000005：常见于 LWJGL 原生库路径含中文，换纯英文临时目录\n- OpenGL 错误：更新显卡驱动，关闭光影或更换渲染器\n- 显卡驱动崩溃：回退稳定版驱动，关闭超频\n- 安全软件拦截：把 TYCL 和游戏目录加入白名单\n\n仍无法解决时，在实例管理 → 启动诊断里生成报告。',
    actions: [{ type: 'diagnostics' }],
  },
  {
    patterns: ['房间号无效', '端口映射', '防火墙允许', '房主掉线', '跨版本联机'],
    answer: '联机排查：\n\n- 房间号无效：确认完整房间号，房主是否仍在线\n- 端口映射：本启动器使用 bore 隧道，一般不需要路由器映射\n- 防火墙：允许 TYCL 和 Java 通过专用/公用网络\n- 房主掉线：房间会关闭，重新开房并发送新房间号\n- 跨版本：双方必须使用相同 Minecraft 版本和相同 Mod 集合',
    actions: [{ type: 'open-page', page: 'multiplayer' }],
  },
  {
    patterns: ['fabric api', '数据包怎么装', '光影兼容', '资源包顺序', 'mod前置'],
    answer: '内容安装：\n\n- Fabric API：大多数 Fabric Mod 的前置，先装对应版本\n- 数据包：放入实例的 datapacks 文件夹，或世界目录\n- 光影兼容：确认光影支持当前加载器和游戏版本\n- 资源包顺序：在资源包界面拖动，越靠上优先级越高\n- Mod 前置：看 Mod 详情页的依赖列表，版本必须匹配',
    actions: [{ type: 'open-mods' }],
  },
  {
    patterns: ['forge和fabric选哪个', 'quilt怎么用', 'neoforge兼容', '版本隔离', '整合包导出'],
    answer: '加载器与实例：\n\n- Forge：老整合包和大量传统 Mod\n- Fabric：轻量、更新快、优化 Mod 多\n- NeoForge：1.20.2+ 的 Forge 分支，注意 Mod 兼容\n- Quilt：Fabric 生态的替代加载器，兼容性有限\n- 版本隔离：每个实例独立 mods、config、saves\n- 整合包导出：实例管理 → 更多 → 导出实例',
    actions: [{ type: 'open-page', page: 'versions' }],
  },
  {
    patterns: ['fps太低', '垂直同步', '渲染距离', '多实例卡', '分配多少内存'],
    answer: '性能：\n\n- FPS 低：Fabric + Sodium + Lithium，关闭光影\n- 垂直同步：关闭可降低输入延迟，但可能出现画面撕裂\n- 渲染距离：8–12 区块，模拟距离 4–8\n- 多实例：不要同时运行多个大型整合包\n- 内存：8 GB 物理内存分配 2–4 GB，16 GB 分配 4–6 GB，32 GB 分配 6–8 GB',
    actions: [{ type: 'open-page', page: 'settings' }],
  },
  {
    patterns: ['存档位置', '导入存档', '迁移实例', '恢复误删存档', '备份世界'],
    answer: '存档与迁移：\n\n- 存档位置：实例目录下的 saves\n- 导入存档：把世界文件夹放进 saves，重启游戏\n- 迁移实例：实例管理 → 更多 → 导出实例，再在新电脑导入\n- 恢复误删：先检查回收站和实例备份，不要继续写入磁盘\n- 备份世界：实例管理 → 世界 → 备份，或直接复制 saves',
    actions: [{ type: 'open-page', page: 'versions' }],
  },
  {
    patterns: ['本地ai模型', 'api key怎么填', '知识库怎么更新', 'ai翻译', 'ai不回答'],
    answer: 'AI 助手：\n\n- 本地模型：设置 → AI 助手，填写 Ollama 地址，例如 http://127.0.0.1:11434/v1\n- API Key：只保存在本机，不会上传\n- 知识库：内置 6500 条问答优先匹配，未命中再请求模型\n- 翻译：资源搜索会先把中文关键词转成英文\n- 不回答：检查网络/模型服务，或把问题描述得更具体',
    actions: [{ type: 'open-page', page: 'ai' }],
  },
];

module.exports = { EXTRA_TOPICS_2 };
