# TYCL / TYCL Lite 交接说明

这份文件是给新电脑上的 AI 或新维护者看的。源码全部在公开仓库，不需要从旧电脑复制工程文件。

## 仓库与版本

- 仓库：https://github.com/youwu2025a3-del/TYCL
- 当前源码基线：以 `main` 最新提交为准（发布时同步更新 `v2.4.6` / `lite-v1.0.0` 标签）
- 正常版：**TYCL 2.4.6**
- 精简版：**TYCL Lite 1.0.0**，长期冻结，不自动更新
- 发布页：
  - https://github.com/youwu2025a3-del/TYCL/releases/tag/v2.4.6
  - https://github.com/youwu2025a3-del/TYCL/releases/tag/lite-v1.0.0

## 两个版本

### TYCL 正常版

- Electron + 原生 JS。
- 完整导航：首页、新闻、联机、游戏库、资源中心、设置、功能中心。
- 主题只有浅色、深色、圣诞。
- 安装器使用 LZMA2，约 98.6 MB。

### TYCL Lite

- 独立产品名 `TYCL Lite`，独立 AppId，独立安装目录。
- 只能保留“游戏库”和“资源中心”两个顶部标签。
- 只允许 Minecraft 版本、Mod、整合包下载和启动。
- 已移除：首页、新闻、联机、AI、功能中心、皮肤、设置、消息中心、自动更新、彩蛋。
- 资源中心只保留整合包 / Mod，AI 找包和 CurseForge 入口必须隐藏。
- 使用 `%APPDATA%\TYCL Lite` 作为独立数据目录。
- 安装器 LZMA2，约 99.7 MB。
- 不要给 Lite 增加新功能或更新检查。

## 关键代码位置

- `src/js/app.js`：路由、Lite 模式隐藏逻辑和顶部双标签。
- `src/css/lite.css`：Lite 全局界面和低内存样式。
- `src/js/pages/versions.js`：游戏库。
- `src/js/pages/resources.js`：Mod / 整合包搜索与下载。
- `electron/installer.js`：版本、依赖、资源下载。
- `electron/net.js`：TY 下载引擎。
- `electron/java.js`：Java 自动匹配和下载。
- `electron/main.js`：主进程与版本公告。
- `src/js/flows.js`：版本更新公告弹窗。
- `CHANGELOG.md`：更新日志。
- `scripts/package-lite.js`、`scripts/installer-lite.js`、`installer/TYCL-Lite.iss`：Lite 构建链。

## TY 下载引擎 2.0

- 只有 6 MB 以上文件才做 Range 分片探测。
- 小文件直接单连接，避免每个资源文件多一次探测请求。
- 依赖并发 12，资源并发 20。
- 大文件 8 分片、2 MB 分片块，失败回退单连接。
- 下载进度最多约每 120ms 上报一次。
- 下载速度显示最近 4 秒滚动值，不再使用累计平均值。
- 下载源优先 BMCLAPI，失败回退官方。

## 资源搜索优化

- 输入防抖 620ms。
- 中文输入法组合期间不触发搜索。
- 单字符不搜索。
- 每页 18 条。
- 卡片使用事件委托，不逐卡绑定监听器。
- 中文查询翻译超时 3.5 秒 / 3 秒。

## 构建命令

```powershell
npm --prefix tycl install
npm --prefix tycl test
node tycl/scripts/check-syntax.js

# 正常版
npm --prefix tycl run package:win
npm --prefix tycl run installer:pack
npm --prefix tycl run update:pack
npm --prefix tycl run pages:pack

# Lite
npm --prefix tycl run package:lite
npm --prefix tycl run installer:lite
```

构建前先关闭 `TYCL` / `TYCL Lite` 进程，否则 `dist` 或 `dist-lite` 可能被锁定。安装器需要 Inno Setup 6（`ISCC.exe`）。Lite 是独立输出目录，不要覆盖正常版。

## GitHub 同步注意事项

旧电脑上 `git push` 曾出现 Windows schannel 凭证错误。可用 `gh auth token` 和 GitHub Contents API / Git Data API 同步，或在新电脑配置好 Git 凭证后再正常 push。仓库里的 `_sync-lite.js` 是被忽略的同步辅助脚本，若没有可重新编写：读取本地受 Git 跟踪文件，与远程 tree 比较，上传变化 blob，创建 tree/commit，最后更新 `main` 和版本标签。

发布新版本时要同步：

- `package.json` 和 `package-lock.json` 版本
- `src/js/flows.js` 版本公告
- `CHANGELOG.md`
- GitHub Release 和标签
- 安装器 / 更新包 SHA-256
- `COS-update-*.json`

## 用户数据不会随仓库迁移

GitHub 里只有源码、构建配置、配图和发布说明，不包含旧电脑的运行数据。以下目录在旧电脑上，若没有备份就无法随仓库恢复：

```text
%APPDATA%\TYCL
%APPDATA%\TYCL Lite
```

里面包含实例、存档、设置、账户、Java 运行时和缓存。新电脑只能重新下载游戏/整合包；如果旧存档没有其他备份，则无法通过源码恢复。

## 维护偏好

- 用户要求直接改代码、实际运行验证，不接受只口头说已修复。
- 不要重新引入已删除的 Apple/系统主题、侧栏折叠、底部“发现新的世界”箭头。
- 改 UI 后必须在实际打包的 Electron 窗口里检查 DOM、计算样式、路由和弹窗。
- 用户对动画速度敏感，非必要不要改超级动效。
- 每轮改动完成后要更新公告、构建并同步 GitHub；Lite 保持冻结。
