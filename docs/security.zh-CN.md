# 安全模型与跨平台边界

[English](./security.md) · **简体中文**

> **通过 JSON Schema 或离线校验绝不等于安全。**
> 每个读取、收集、归档或恢复插件数据目录的消费者，都**必须**在运行时独立执行以下全部安全边界。

## 1. 四条安全不变量（规范性）

1. **声明目录 ≠ 获得文件访问授权**：`package.json` 中的 `dsh.dataDirs` 仅是元数据。恢复/导入期间，消费者必须按目标机本机声明白名单与用户确认逐项校验目标路径；归档包内的路径绝不授予写入权限。
2. **发现目录 ≠ 自动收集数据**：未经用户明确选择或授权，消费者不得将已声明的插件目录静默纳入自动/定时备份。
3. **收集数据 ≠ 上传数据**：本协议不授予任何网络同步、遥测或外部传输权限。
4. **消费者独立执行**：每个消费者必须自行实现禁区拒绝、敏感文件过滤、符号链接/junction 检查与恢复目标围栏。

## 2. 任意路径防御

### 2.1 严格相对 `path` 值

在协议 `v1`、`v2` 和 `v3` 中，`package.json` 的 `path` 字段必须是安全的相对路径（禁止前导 `/`、`\`、盘符 `C:`、UNC 路径 `\\server\share`、`~`、`.`、`..`、重复 `//`、结尾 `/`、控制字符/NUL 及保留前缀 `@$`）。
公共协议禁止在 `package.json` 中直接填写绝对路径。

### 2.2 禁用的主目录外绝对目录

当 `allowOutsideHome: true`（配合 `id` 与 `env`/`resolve`）解析到用户主目录之外时，消费者必须拒绝盘符根、用户主目录本身、用户主目录祖先以及操作系统/系统目录（首路径段，大小写不敏感匹配）：

- **Windows**：`windows`、`program files`、`program files (x86)`、`programdata`、`$recycle.bin`、`system volume information`、`users`（含其他用户主目录）、`system32`。
- **POSIX（Linux / macOS）**：`etc`、`usr`、`var`、`bin`、`sbin`、`boot`、`dev`、`proc`、`sys`、`root`、`home`（含其他用户主目录）、`lib`、`lib32`、`lib64`、`libx32`、`libexec`。

*（注：`system32`、`libx32`、`libexec` 与 `users` 反映了参考实现 `dsh-config-manager@v0.18.0` 已验证的拦截规则。）
*

### 2.3 禁认领的 `$DSH_HOME` 路径（协议 v2+）

当声明面向 `root: "dshHome"` —— 或在 `$DSH_HOME` 位于用户主目录内（默认 `~/.dsh`）时经 `osHome` 路径指向 `$DSH_HOME` —— 消费者必须按完整路径段、大小写不敏感拒绝宿主控制面与噪声路径（详见 [`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md) §5.13）：

- 控制面文件：`settings.yaml`、`cordis.patch.yml`、`AGENTS.md`、`.credentials.yaml`。
- 控制面目录：`profiles`、`sessions`、`credentials`、`storages`、`attachments`、`skills`、`.agent-presets`。
- 消费者控制面与预留根：`dsh-config-manager`、`sync`、`market`、`exports`、`plugin-data`。
- 结构性噪声：`node_modules`、`.git`、`cache`、`logs`、`tmp`、`.tmp`。

按完整路径段边界匹配：`storages` 与 `storages/foo` 被禁止，`storages-extra` 允许。

## 3. 跨平台路径与环境变量边界

- **分隔符与盘符**：校验前将反斜杠归一化为 `/`；比较时将 Windows 盘符统一转为大写。
- **环境变量名**：Windows 上环境变量**名**大小写不敏感；POSIX（Linux/macOS）上大小写敏感。消费者必须遵循宿主操作系统惯例，不得假设统一大小写。
- **路径大小写敏感性**：Windows 路径大小写不敏感比较；POSIX 路径大小写敏感比较。
  - **已知边界（macOS APFS）**：默认 macOS APFS 为大小写不敏感，而当前参考规则将其视为 POSIX 处理。该差异作为显式边界记录，留待未来 RFC 评审。
- **已知边界（macOS 系统路径）**：`/System`、`/Library`、`/Applications`、`/private`、`/opt` 等目录尚未列入当前 v1/v2 禁用段清单。运行在 macOS 上的消费者可执行更严格的宿主级拦截，未来 RFC 可将其标准化。

## 4. 符号链接、Junction、`resolve` 与 TOCTOU

- **`resolve.from`**：仅读取单个普通 JSON 文件（≤ 64 KiB，单一顶层键）。读取前消费者必须经 `lstat` + realpath 围栏逐段校验位于用户主目录内；任何符号链接、Windows junction/重解析点、路径越界或无法验证对象都**必须**产出 `resolve.unsafe-path` 并跳过该区域，**绝不**回退到 `path`。
- **`resolve.fromSetting`（协议 v3）**：严格由宿主仅代理**声明插件自身的设置命名空间**（绝不暴露原始 `settings.yaml`、宿主设置或其他插件命名空间），并必须拒绝原型污染路径段（`__proto__`、`constructor`、`prototype`）。解析结果仍须经过完整的根归类、禁区拦截与符号链接/junction 校验。
- **SQLite WAL 快照与恢复（`consistency: "sqlite-wal"`，协议 v3）**：导出时消费者必须以只读方式经在线备份 API 捕获数据库（跳过裸 `-wal`/`-shm` 伴生文件）；恢复时必须清理目标前缀处残留的 `-wal`/`-shm` 文件，避免重放旧帧导致损坏。
- **目录扫描**：消费者不得跟随符号链接、Windows NTFS junction 或目录重解析点（涵盖根、祖先及子目录）。
- **恢复围栏**：恢复写入必须重新校验目标包含关系并拒绝符号链接/junction 穿越，同时阻断指向同一物理路径的冲突重复写入（`target-conflict`）。
- **残余 TOCTOU 风险**：单次 `lstat`/`realpath` 校验后紧接 `open`/`write` 仍保留经典的 TOCTOU（检查与使用时间差）窗口。句柄锁定遍历（`openat`/`O_NOFOLLOW`）作为未来改进项暂缓。

## 5. 独立敏感文件过滤

即使插件未在 `exclude` 中排除敏感文件，消费者仍应独立过滤已知凭据/密钥模式（例如 `.credentials.yaml`、`secrets.*`、`.env*`、私钥、令牌文件）。
声明内容绝不能绕过消费者自身的密钥脱敏策略。

---

[← 返回文档导航](../README.zh-CN.md)
