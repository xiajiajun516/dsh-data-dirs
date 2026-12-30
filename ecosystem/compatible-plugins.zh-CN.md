# 兼容插件目录

[English](./compatible-plugins.md) · **简体中文**

本目录由 `registry/plugins.json` 自动生成，记录具备可验证公开证据的 DSH 插件 `dsh.dataDirs` 静态校验结果。

> **静态校验边界声明**：`verified` 仅代表插件默认分支 `package.json` 通过了 JSON Schema 与第二层静态语义校验，**不代表**已通过真实端到端备份、恢复或运行时安全测试（`endToEndTested: false`）。

## 1. 已通过静态验证（12）

| 插件包名 | 仓库 | Manifest 路径 | 协议版本 | 区域数 | 最新 Tag | Commit | 验证日期 |
|---|---|---|---|---:|---|---|---|
| `@ash-qw/dsh-theme-prts` | [`ash-qw/dsh-theme-prts`](https://github.com/ash-qw/dsh-theme-prts) | `package.json` | `v2` | 3 | `v5.5.4` | [`1acda108`](https://github.com/ash-qw/dsh-theme-prts/blob/1acda108d169f94bc6abfd97a4b56c3c040c1c82/package.json) | 2026-12-30 |
| `@dickpy/dsh-imagegen` | [`dickpy/dsh-imagegen`](https://github.com/dickpy/dsh-imagegen) | `package.json` | `v2` | 10 | `v1.27.4` | [`136c9fdd`](https://github.com/dickpy/dsh-imagegen/blob/136c9fdd9219b5e03fd8778778f7eb9cdf522c94/package.json) | 2026-12-29 |
| `dsh-plugin-wallpaper-engine` | [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine) | `package.json` | `v1` | 11 | `v1.5.6` | [`d3a078bb`](https://github.com/elysia395/dsh-wallpaper-engine/blob/d3a078bb7eaf515af42d6e8dc5a47f2e0b0748b4/package.json) | 2026-12-30 |
| `@escapekarma49/dsh-memory-evolve` | [`EscapeKarma/dsh-memory-evolve`](https://github.com/EscapeKarma/dsh-memory-evolve) | `package.json` | `v3` | 1 | `v26092802` | [`eed50b3a`](https://github.com/EscapeKarma/dsh-memory-evolve/blob/eed50b3a8ac67492a04a149c0bfb6f3442483269/package.json) | 2026-12-30 |
| `@mengbot/mem` | [`EternalNight996/memory-eternal`](https://github.com/EternalNight996/memory-eternal) | `package.json` | `v3` | 7 | `v0.62.2` | [`4db1a13b`](https://github.com/EternalNight996/memory-eternal/blob/4db1a13b0f092aeaacd2dddfdea4c2202c7e8979/package.json) | 2026-12-30 |
| `@iasiv5/dsh-skins` | [`iasiv5/dsh-skins`](https://github.com/iasiv5/dsh-skins) | `package.json` | `v2` | 2 | `v1.5.39` | [`95d41f2c`](https://github.com/iasiv5/dsh-skins/blob/95d41f2c74d0321f6072e8cbeac7cc848e1f3634/package.json) | 2026-12-30 |
| `dsh-warp-prism` | [`kamasylvia/dsh-warp-prism`](https://github.com/kamasylvia/dsh-warp-prism) | `package.json` | `v1` | 1 | `v0.11.5` | [`cfc8b98c`](https://github.com/kamasylvia/dsh-warp-prism/blob/cfc8b98cf90913a49c1847c864c5441f21c82599/package.json) | 2026-12-30 |
| `dsh-mnemon` | [`omdsh-dev/dsh-mnemon`](https://github.com/omdsh-dev/dsh-mnemon) | `package.json` | `v1` | 5 | `v1.0.11` | [`14351ab4`](https://github.com/omdsh-dev/dsh-mnemon/blob/14351ab43861cd57687a5828e3e0e6503f7cbb5c/package.json) | 2026-12-30 |
| `dsh-pet` | [`PC2005-cloud/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet) | `dsh-pet/package.json` | `v2` | 1 | `v0.4.15` | [`a02a498c`](https://github.com/PC2005-cloud/dsh-pet/blob/a02a498ca4384c5f71c5aac7039b62c5222c1b8e/dsh-pet/package.json) | 2026-12-30 |
| `dsh-mobile` | [`saya-ch/dsh-mobile`](https://github.com/saya-ch/dsh-mobile) | `package.json` | `v2` | 1 | `windows-v0.1.10` | [`a4b96acb`](https://github.com/saya-ch/dsh-mobile/blob/a4b96acbb21105888a111ac41dca631b02fd76fe/package.json) | 2026-12-30 |
| `@modusensus/dsh-mneme` | [`slow-stack/mneme`](https://github.com/slow-stack/mneme) | `dsh-mneme/package.json` | `v3` | 7 | `v0.19.0` | [`a491fb1a`](https://github.com/slow-stack/mneme/blob/a491fb1ac76e376a773bac9f66c5d898bb5eb6d7/dsh-mneme/package.json) | 2026-12-29 |
| `dsh-computer-use-win` | [`Yu-tao-Li/dsh-computer-use-win`](https://github.com/Yu-tao-Li/dsh-computer-use-win) | `package.json` | `v2` | 2 | `v0.7.3` | [`d4099078`](https://github.com/Yu-tao-Li/dsh-computer-use-win/blob/d4099078914138f8141912b7c0d0ead137717981/package.json) | 2026-12-30 |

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
