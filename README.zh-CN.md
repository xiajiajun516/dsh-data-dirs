# `dsh-data-dirs`

> [English](./README.md) | **中文**

DeepSeek Harness（DSH）生态中 **`dsh.dataDirs`** 插件数据目录声明协议的独立、权威、工具无关规范、JSON Schema 与语言无关一致性测试套件。

## 双轨版本说明（严格解耦）

| 版本轨道 | 当前值 | 含义 |
|---|---|---|
| **规范仓库版本（Repo SemVer）** | `v1.1.0` | 本仓库规范、Schema、CLI 与一致性测试套件的 Git Tag 版本 |
| **协议版本（`dsh.dataDirsVersion`）** | `1`、`2` | 写在插件 `package.json` 的 `dsh` 对象下的整数 |

> 请**不要**将本仓库的 SemVer 标签写入 `dsh.dataDirsVersion`。当前有效的协议版本值为 `1`（省略时默认）与 `2`（新增 `root: "osHome" | "dshHome"`）。详见 [兼容性政策](./docs/compatibility.md)。

## 三分钟上手（插件作者）

在插件的 `package.json` 中加入 `dsh.dataDirs`：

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
        "label": { "zh": "插件配置", "en": "Plugin Config" },
        "exclude": ["*.log", "cache"]
      }
    ]
  }
}
```

推荐使用 [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) 校验完整 `dsh` 对象（含 `dataDirsVersion` ↔ `root` 联动约束）；若仅校验 `dataDirs` 数组片段，请使用 [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json)。

## 离线 CLI 与编程校验 API

`dsh-data-dirs` 提供**零运行时依赖**的离线校验 CLI，覆盖 Layer 1（JSON Schema 结构与版本联动）与 Layer 2（静态语义、`$DSH_HOME` 控制面禁认领路径、嵌套深度、重复 `id`、父级 `exclude` 冲突与区域上限）：

```bash
# 校验当前目录 ./package.json
npx dsh-data-dirs validate

# 严格模式校验指定插件 manifest，并输出机器可读 JSON
npx dsh-data-dirs validate path/to/package.json --strict --json

# 直接校验独立 "dsh" 对象 JSON 文件
npx dsh-data-dirs validate examples/v2/full-coverage.json --dsh-only
```

退出码：`0` 校验通过，`1` 声明不合法（或开启 `--strict` 时存在 warning），`2` 参数、读盘或 JSON 解析错误。

编程 API（ESM + TypeScript 类型声明）：

```js
import { validateManifest, validateDshObject } from 'dsh-data-dirs';
import dshObjectSchema from 'dsh-data-dirs/schema/dsh-object.schema.json' with { type: 'json' };
```

## 四条安全不变量

1. **声明目录 ≠ 获得文件访问授权**：消费者必须在恢复时执行本机白名单与用户确认。
2. **发现目录 ≠ 自动收集数据**：未经用户明确同意，不得静默纳入自动/定时备份。
3. **收集数据 ≠ 上传数据**：本协议不授予任何同步、遥测或网络外发权限。
4. **通过 JSON Schema ≠ 安全**：每个消费者都必须独立执行禁区拦截、敏感文件过滤、符号链接/junction 拒绝与目标围栏。

完整安全要求见 [安全模型](./docs/security.md)。

## 仓库导览

| 路径 | 说明 |
|---|---|
| [`SPECIFICATION.md`](./SPECIFICATION.md) | **规范性权威**协议正文（英文） |
| [`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md) | 官方同步中文翻译 |
| [`bin/dsh-data-dirs.mjs`](./bin/dsh-data-dirs.mjs) | 零依赖离线校验 CLI（`npx dsh-data-dirs validate`） |
| [`src/`](./src/index.mjs) | 零依赖校验器内核（`validateManifest`、`validateDshObject`） |
| [`types/index.d.ts`](./types/index.d.ts) | 编程 API 的 TypeScript 类型声明 |
| [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) | `dsh` 对象 Draft 2020-12 Schema（含版本与 `root` 条件约束） |
| [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json) | `dataDirs` 数组 Draft 2020-12 Schema |
| [`examples/`](./examples/README.md) | 经过校验的 v1 与 v2 示例声明 |
| [`conformance/`](./conformance/README.md) | 语言无关一致性测试套件（`01-schema`、`02-static-semantics`、`03-resolution-and-safety`） |
| [`docs/security.md`](./docs/security.md) | 威胁模型、禁区表、跨平台边界与 TOCTOU 披露 |
| [`docs/compatibility.md`](./docs/compatibility.md) | 双轨版本、兼容性政策、未知字段规则与弃用 `$id` 别名 |
| [`docs/implementing.md`](./docs/implementing.md) | 备份/迁移/同步工具实现指南 |
| [`docs/history.md`](./docs/history.md) | 协议演进历史与 `dsh-config-manager` 源提交溯源 |
| [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md) | 仅收录公开可验证证据的兼容插件登记表 |
| [`GOVERNANCE.md`](./GOVERNANCE.md) | RFC 流程、生命周期、发版、漏洞披露与争议裁决 |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | 编辑性修复、向量补充、插件登记与 RFC 参与方式 |
| [`SECURITY.md`](./SECURITY.md) | 安全漏洞报告渠道 |
| [`CHANGELOG.md`](./CHANGELOG.md) | 仓库发布变更记录 |

## 本地验证

```bash
npm ci
npm test
```

`npm test` 会使用 Ajv（Draft 2020-12）编译双 Schema 与测试套件元 Schema、将 Layer 1（`01-schema/`）与零依赖校验器交叉核验、直接执行 Layer 2（`02-static-semantics/`）与 `examples/`、运行 CLI 单测（`test/cli.test.mjs`），并检查全部相对 Markdown 链接。

## 参考实现

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) 是本协议的**参考实现 #1**。任何消费者实现与本仓库发生分歧时，均以 `SPECIFICATION.md` 与 `conformance/` 为准（见 [`GOVERNANCE.md`](./GOVERNANCE.md)）。

## 许可证

[MIT](./LICENSE) © 2026 xiajiajun516
