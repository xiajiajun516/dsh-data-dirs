# 插件开发者教程

[English](./plugin-guide.md) · **简体中文**

本教程面向插件作者，按步骤说明如何在 `package.json` 中声明 `dsh.dataDirs`、执行离线校验并登记插件。权威规则、完整字段定义及 `$DSH_HOME` 禁区清单请查阅 [`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md)。

## 1. 选择协议版本

在 `package.json` 的 `dsh` 对象下设置 `dsh.dataDirsVersion`（**不要**填入本仓库 npm 包的 SemVer 版本号如 `1.2.0`）：

| 协议版本 | 适用场景 | 核心能力 |
|---|---|---|
| `1` *（或省略）* | 数据位于 OS 用户主目录（`~/.<plugin>` 或 `AppData/...`） | 相对路径、`role`、`backup`、`id`、`children`、`env`、`resolve.from`、`allowOutsideHome` |
| `2` | 数据位于 `$DSH_HOME/<plugin>` | 新增 `root: "osHome" \| "dshHome"` 与 v2+ 物理包含归类 |
| `3` | 用户自定义路径存在 DSH 宿主插件设置中，或目录包含 WAL 模式 SQLite 数据库 | 新增 `resolve.fromSetting` 与 `consistency: "sqlite-wal"` |

## 2. 在 `package.json` 中声明数据目录

接入无需添加任何运行时依赖，选择最贴合你插件布局的最小声明即可：

### 最小 v1 示例（OS 用户主目录）

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 1,
    "dataDirs": [
      {
        "path": ".my-dsh-plugin",
        "id": "main",
        "role": "config",
        "label": { "en": "Plugin Config", "zh": "插件配置" },
        "exclude": ["*credential*", "*.log", "cache"]
      }
    ]
  }
}
```

### 协议 v2 示例（`$DSH_HOME` 根）

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 2,
    "dataDirs": [
      {
        "path": "my-dsh-plugin",
        "root": "dshHome",
        "id": "main",
        "role": "config",
        "exclude": ["*credential*", "*.log"]
      }
    ]
  }
}
```

### 协议 v3 示例（`resolve.fromSetting` 与 `consistency: "sqlite-wal"`）

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 3,
    "dataDirs": [
      {
        "path": "memory",
        "root": "dshHome",
        "id": "memory-db",
        "role": "assets",
        "resolve": { "fromSetting": "memoryDir" },
        "consistency": "sqlite-wal",
        "allowOutsideHome": true
      }
    ]
  }
}
```

更多经 CI 校验的示例（含嵌套 `children`、`env` 覆盖及完整 v2/v3 用例）见 [`examples/README.md`](../examples/README.md)。

**相互依赖的数据放在同一个区域**：`children` 中的父子区域可被独立勾选和恢复。如果配置文件引用了资源文件、两者必须同进同出（例如状态文件引用的资源在失去引用后会被垃圾回收清理），不要把它们拆成父子区域，直接把目录声明为单个区域，避免部分恢复后出现悬空引用或数据丢失。`children` 只用于备份/恢复生命周期真正独立的子目录。

## 3. 在本地与 CI 中验证

直接运行零运行时依赖的离线 CLI（需 Node.js `>= 20`）：

```bash
# 校验当前目录 ./package.json
npx dsh-data-dirs validate

# CI 严格模式并输出机器可读 JSON
npx dsh-data-dirs validate path/to/package.json --strict --json

# 校验独立的 "dsh" 对象 JSON 文件
npx dsh-data-dirs validate examples/v3/full-coverage-v3.json --dsh-only

# 覆盖默认 1 MiB 文件大小上限（1..16777216 字节）
npx dsh-data-dirs validate path/to/package.json --max-bytes 2097152
```

| 退出码 | 含义 |
|:---:|---|
| `0` | 声明合法 |
| `1` | 声明不合法（或开启 `--strict` 时存在警告） |
| `2` | CLI 参数、文件读取、`file-too-large` 或 JSON 解析错误 |

在 JavaScript/TypeScript 工具或测试中调用编程 API：

```bash
npm install -D dsh-data-dirs
```

```js
import { validateManifest } from 'dsh-data-dirs';
import manifest from './package.json' with { type: 'json' };

const result = validateManifest(manifest, { strict: true });
if (!result.ok) {
  console.error(result.diagnostics);
  process.exit(1);
}
```

在单元测试中可以直接对结果做断言：

```js
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { validateManifest } from 'dsh-data-dirs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')); // 按声明所在的 manifest 路径调整
const result = validateManifest(pkg, { strict: true });
assert.ok(result.ok, result.diagnostics.map(d => d.message).join('\n'));
```

`validateManifest` 只校验声明本身，不知道插件运行期如何解析目录；请保留单独的测试，把 `dataDirs[].path` 钉在你们的运行期路径逻辑上（例如 `dataDirForProfile()`）。

## 4. 发布前安全自查

- 确保每个 `path` 严格为相对 POSIX 路径（禁止前导 `/`、`~`、`..`、反斜杠、结尾 `/`、首尾空格或 `@$`）。
- 排除凭据、令牌、私钥与可重建缓存（或在 `children` 中将缓存子目录标为 `role: "cache"`）。
- 使用 `allowOutsideHome: true` 配合 `env` 或 `resolve` 时，务必提供稳定的 `id`。
- 避免认领 `$DSH_HOME` 下的保留控制面与噪声路径（见 [`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md) §5.13）。
- 完整威胁模型请阅读 [`docs/security.zh-CN.md`](./security.zh-CN.md)。

## 5. 将插件提交至生态目录

当包含合法声明的提交或发行版公开后，请填写 [插件提交](https://github.com/xiajiajun516/dsh-data-dirs/issues/new?template=plugin-submission.yml) 表单，提供仓库、manifest 路径、`dataDirsVersion`、证据链接（已合并的 PR 或提交、发行标签或 npm 版本、验证日期）以及表单要求的各项确认。声明与证据中不得包含敏感信息、凭据或个人数据；完整贡献规则见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)。

审核通过的插件会进入 [`registry/sources.json`](../registry/sources.json) 配置的 Registry 输入源（上游 `awesome-dsh-plugin` 目录加种子条目），或通过 GitHub Code Search 发现（含 fork；定时运行，或手动触发时 `discover_search=true`），或通过每天对上游目录条目的限量增量扫描发现——新的优先，默认每轮 5,000 条；只有 manifest 确实声明了 `dsh.dataDirs` 的仓库才会进入名单。`Registry Sync` 工作流每天（UTC `0 3 * * *`，冬令时柏林时间 04:00；GitHub Actions cron 不随夏令时调整）或手动 `workflow_dispatch` 运行，重新生成 [`registry/plugins.json`](../registry/plugins.json) 与渲染后的兼容名单，推送固定分支 `automation/registry-sync`，并由 GitHub App `dsh-data-dirs-registry-sync` 创建或更新唯一的 Pull Request。必需的 `validate` CI 检查通过后，由维护者人工合并该 Pull Request——没有自动合并，也不强制独立审批（required approvals = 0）。请**勿**手改 `registry/plugins.json`、`ecosystem/compatible-plugins.md`、`ecosystem/compatible-plugins.zh-CN.md` 或两个 README 中的 `REGISTRY` 区块。

> 静态校验仅证明你的 `package.json` 声明符合协议语法与静态规则，**不代表**已经过真实的端到端备份、恢复或运行时安全测试。
