# dsh-data-dirs

[![npm version](https://img.shields.io/npm/v/dsh-data-dirs?label=npm)](https://www.npmjs.com/package/dsh-data-dirs)
[![CI](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml/badge.svg)](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

**面向 DeepSeek Harness（DSH）生态插件数据目录声明的独立开放协议。**

[English](README.md) · **简体中文**

仓库与 npm 包版本 **`v1.2.0`**（SemVer） · 线上协议版本 **`dsh.dataDirsVersion`**：`1`、`2`、`3`（严格解耦，见 [兼容性政策](./docs/compatibility.zh-CN.md)）。

## 解决什么问题

DSH 插件通常将配置、媒体库与缓存存放在插件安装目录之外（例如 `~/.<plugin>/`、`$DSH_HOME/<plugin>/` 或用户自定义目录）。缺少统一声明时，备份、迁移与同步工具只能靠硬编码或猜测路径，极易遗漏数据。

`dsh-data-dirs` 提供工具无关的元数据规范、Draft 2020-12 JSON Schema、零运行时依赖离线校验 CLI 以及语言无关一致性测试套件。

## 工作原理

```mermaid
flowchart LR
  P["插件 package.json<br/>dsh.dataDirs (v1 / v2 / v3)"] --> V["离线校验器 / CI<br/>Schema + 静态规则"]
  P --> T["兼容工具<br/>备份 · 迁移 · 同步"]
  T --> D["安全发现数据目录"]
```

> 声明目录**绝不**授予文件写入权限、不会触发静默自动备份，也不会授予网络上传权限。消费者必须在运行时独立执行 [安全模型](./docs/security.zh-CN.md) 中的全部防线。

## 快速接入

在插件 `package.json` 中加入 `dsh.dataDirs`（无需增加任何运行时依赖）：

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
        "exclude": ["*credential*", "*.log", "cache"]
      }
    ]
  }
}
```

使用 Node.js `>= 20` 执行离线校验：

```bash
npx dsh-data-dirs validate
```

协议 `v2`（`root: "dshHome"`）、`v3`（`resolve.fromSetting`、`consistency: "sqlite-wal"`）、CI `--strict` 参数及编程 API 用法，请参阅 [插件开发者教程](./docs/plugin-guide.zh-CN.md) 与 [`examples/`](./examples/README.md)。

## 兼容插件生态

<!-- REGISTRY:START -->
> 静态校验仅确认 `package.json` 语法与静态协议规则合规，**不代表**已完成端到端备份、恢复或运行时安全测试。

| 插件 | 仓库 | 协议版本 | 区域数 | 状态 |
|---|---|---|---:|---|
| `@dickpy/dsh-imagegen` | [`dickpy/dsh-imagegen`](https://github.com/dickpy/dsh-imagegen) | `v2` | 10 | 静态已验证 |
| `dsh-plugin-wallpaper-engine` | [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine) | `v1` | 11 | 静态已验证 |
| `dsh-warp-prism` | [`kamasylvia/dsh-warp-prism`](https://github.com/kamasylvia/dsh-warp-prism) | `v1` | 1 | 静态已验证 |
| `dsh-mnemon` | [`omdsh-dev/dsh-mnemon`](https://github.com/omdsh-dev/dsh-mnemon) | `v1` | 5 | 静态已验证 |
| `dsh-pet` | [`PC2005-cloud/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet) | `v2` | 1 | 静态已验证 |
| `dsh-mobile` | [`saya-ch/dsh-mobile`](https://github.com/saya-ch/dsh-mobile) | `v2` | 1 | 静态已验证 |
| `@modusensus/dsh-mneme` | [`slow-stack/mneme`](https://github.com/slow-stack/mneme) | `v3` | 7 | 静态已验证 |
| `dsh-computer-use-win` | [`Yu-tao-Li/dsh-computer-use-win`](https://github.com/Yu-tao-Li/dsh-computer-use-win) | `v2` | 2 | 静态已验证 |

共 **8** 个静态已验证插件；完整名单与验证证据见 [`ecosystem/compatible-plugins.zh-CN.md`](./ecosystem/compatible-plugins.zh-CN.md)。
<!-- REGISTRY:END -->

## 文档导航

| 文档 | 面向读者与用途 |
|---|---|
| [规范译本（`SPECIFICATION.zh-CN.md`）](./SPECIFICATION.zh-CN.md) | 与英文权威规范 [SPECIFICATION.md](./SPECIFICATION.md) 同步的协议正文与诊断码 |
| [插件开发者教程](./docs/plugin-guide.zh-CN.md) | 从声明编写、本地校验到登记插件的完整步骤 |
| [工具开发者集成指南](./docs/implementing.zh-CN.md) | 在备份、迁移与同步工具中独立实现 `dsh.dataDirs` |
| [安全模型](./docs/security.zh-CN.md) | 威胁模型、禁区规则、链接拒绝与 TOCTOU 边界 |
| [兼容性与版本政策](./docs/compatibility.zh-CN.md) | 三轨解耦版本、未知字段策略与 Strict 模式契约 |
| [常见问题（FAQ）](./docs/faq.zh-CN.md) | 插件作者与工具实现者的高频疑问 |
| [示例](./examples/README.md) 与 [一致性测试套件](./conformance/README.md) | 经校验的 `v1`/`v2`/`v3` 样例与语言无关测试向量 |

## 相关项目

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) 是参考消费者实现 #1（支持协议版本 `1`、`2` 与 `3`）。`dsh-data-dirs` 独立治理：任何消费者实现与本仓库发生分歧时，均按 [`GOVERNANCE.md`](./GOVERNANCE.md) 以 [`SPECIFICATION.md`](./SPECIFICATION.md) 与 [`conformance/`](./conformance/README.md) 为准。

## 参与贡献与许可证

- **接入并登记插件**：通过 `npx dsh-data-dirs validate` 校验后，按 [`CONTRIBUTING.md`](./CONTRIBUTING.md) 提交 PR。
- **补充测试向量或勘误**：提 PR 前在本地运行 `npm ci && npm test`。
- **提议协议变更**：按 [`GOVERNANCE.md`](./GOVERNANCE.md) 提交标题为 `[RFC] <标题>` 的 GitHub Issue。

[MIT](./LICENSE) © 2026 xiajiajun516
