# 兼容插件目录

[English](./compatible-plugins.md) · **简体中文**

本目录由 `registry/plugins.json` 自动生成，记录具备可验证公开证据的 DSH 插件 `dsh.dataDirs` 静态校验结果。

> **静态校验边界声明**：`verified` 仅代表插件默认分支 `package.json` 通过了 JSON Schema 与第二层静态语义校验，**不代表**已通过真实端到端备份、恢复或运行时安全测试（`endToEndTested: false`）。

## 1. 已通过静态验证（8）

| 插件包名 | 仓库 | Manifest 路径 | 协议版本 | 区域数 | 最新 Tag | Commit | 验证日期 |
|---|---|---|---|---:|---|---|---|
| `@dickpy/dsh-imagegen` | [`dickpy/dsh-imagegen`](https://github.com/dickpy/dsh-imagegen) | `package.json` | `v2` | 10 | `v1.27.4` | [`136c9fdd`](https://github.com/dickpy/dsh-imagegen/blob/136c9fdd9219b5e03fd8778778f7eb9cdf522c94/package.json) | 2026-12-29 |
| `dsh-plugin-wallpaper-engine` | [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine) | `package.json` | `v1` | 11 | `v1.5.6` | [`99d06ee7`](https://github.com/elysia395/dsh-wallpaper-engine/blob/99d06ee74913542c43ab0059785458d77a66b691/package.json) | 2026-12-29 |
| `dsh-warp-prism` | [`kamasylvia/dsh-warp-prism`](https://github.com/kamasylvia/dsh-warp-prism) | `package.json` | `v1` | 1 | `v0.11.4` | [`925c2853`](https://github.com/kamasylvia/dsh-warp-prism/blob/925c285368a0042c29d0804f2bbf54987c7313d7/package.json) | 2026-12-29 |
| `dsh-mnemon` | [`omdsh-dev/dsh-mnemon`](https://github.com/omdsh-dev/dsh-mnemon) | `package.json` | `v1` | 5 | `v1.0.10` | [`16cb84e3`](https://github.com/omdsh-dev/dsh-mnemon/blob/16cb84e35d5dda9891562bc8b92036d37d926581/package.json) | 2026-12-29 |
| `dsh-pet` | [`PC2005-cloud/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet) | `dsh-pet/package.json` | `v2` | 1 | `v0.4.14` | [`fa90689b`](https://github.com/PC2005-cloud/dsh-pet/blob/fa90689bddb238ebfa7009e5296f0045545a9a70/dsh-pet/package.json) | 2026-12-29 |
| `dsh-mobile` | [`saya-ch/dsh-mobile`](https://github.com/saya-ch/dsh-mobile) | `package.json` | `v2` | 1 | `windows-v0.1.8-alpha` | [`ab795c80`](https://github.com/saya-ch/dsh-mobile/blob/ab795c8003327a5324ad1f30fb614cb4061e9041/package.json) | 2026-12-29 |
| `@modusensus/dsh-mneme` | [`slow-stack/mneme`](https://github.com/slow-stack/mneme) | `dsh-mneme/package.json` | `v3` | 7 | `v0.19.0` | [`a491fb1a`](https://github.com/slow-stack/mneme/blob/a491fb1ac76e376a773bac9f66c5d898bb5eb6d7/dsh-mneme/package.json) | 2026-12-29 |
| `dsh-computer-use-win` | [`Yu-tao-Li/dsh-computer-use-win`](https://github.com/Yu-tao-Li/dsh-computer-use-win) | `package.json` | `v2` | 2 | `v0.7.3` | [`b659a138`](https://github.com/Yu-tao-Li/dsh-computer-use-win/blob/b659a138ee4e9722d541b70fc53894d5836ed88e/package.json) | 2026-12-29 |

## 2. 已发现 / 待接入（1）

| 仓库 | Manifest 路径 | 跟踪链接 | 检查 Commit | 说明 |
|---|---|---|---|---|
| [`Fei-Craft/DS-Bot`](https://github.com/Fei-Craft/DS-Bot) | `ds-bot/package.json` | [Tracking](https://github.com/Fei-Craft/DS-Bot/pull/4332) | [`e818174f`](https://github.com/Fei-Craft/DS-Bot/blob/e818174f1d48b06150989ee21239c2ed5bf05e66/ds-bot/package.json) | 默认分支尚未声明 `dsh.dataDirs` |

## 3. 未通过静态验证（0）

*当前无未通过插件。*

## 4. 陈旧 / 暂无法确认（0）

*当前无陈旧记录。*

## 5. 登记你的插件

请按 [`CONTRIBUTING.md`](../CONTRIBUTING.md) 提交 PR 更新 `registry/sources.json`（确认先通过 `npx dsh-data-dirs validate` 校验）。
