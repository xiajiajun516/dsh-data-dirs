#!/usr/bin/env node
/**
 * Deterministic, injection-safe bilingual renderer for `dsh-data-dirs` ecosystem views.
 *
 * Updates 4 target files from `registry/plugins.json`:
 *  1. `ecosystem/compatible-plugins.md`
 *  2. `ecosystem/compatible-plugins.zh-CN.md`
 *  3. `README.md` (`<!-- REGISTRY:START -->` .. `<!-- REGISTRY:END -->` only)
 *  4. `README.zh-CN.md` (`<!-- REGISTRY:START -->` .. `<!-- REGISTRY:END -->` only)
 *
 * IMPORTANT: Replacing multiple files sequentially via per-file atomic rename does NOT provide
 * true multi-file transactional atomicity (e.g. against hard process kill or power loss).
 * This renderer generates and validates ALL outputs in memory first, snapshots original bytes,
 * writes via same-dir temp files + atomic rename, performs best-effort reverse rollback on
 * mid-flight failure, and explicitly reports any files requiring manual recovery if rollback fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateRegistryMarkers,
  hasLanguageSwitcherLink,
} from '../conformance/run-schema-suite.mjs';
import { sanitizeDisplayText, isValidRepoSlug } from './sync-registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PLUGINS_PATH = path.join(ROOT, 'registry', 'plugins.json');
const DEFAULT_TARGETS = {
  enCatalog: path.join(ROOT, 'ecosystem', 'compatible-plugins.md'),
  zhCatalog: path.join(ROOT, 'ecosystem', 'compatible-plugins.zh-CN.md'),
  enReadme: path.join(ROOT, 'README.md'),
  zhReadme: path.join(ROOT, 'README.zh-CN.md'),
};

const START_MARKER = '<!-- REGISTRY:START -->';
const END_MARKER = '<!-- REGISTRY:END -->';
const MARKDOWN_SPECIAL_RE = /([\\|[\]<>`*_])/g;

export function assertSafeGitHubUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[^\s)]*)?$/.test(url)) {
    throw new Error(`Unsafe GitHub URL rejected during render: ${String(url)}`);
  }
  return url;
}

/**
 * Sanitizes untrusted remote text (stripping control/zero-width/BiDi/HTML tags)
 * and escapes Markdown special characters to prevent table breakout or injection.
 */
export function escapeMarkdownCell(value, maxLen = 120) {
  const clean = sanitizeDisplayText(value, maxLen);
  if (!clean) return '—';
  return clean.replace(MARKDOWN_SPECIAL_RE, '\\$1');
}

function formatDate(iso) {
  if (typeof iso !== 'string' || iso.length < 10) return '—';
  return iso.slice(0, 10);
}

function formatCommitLink(plugin) {
  const sha = plugin.evidence?.commitSha;
  const manifestUrl = plugin.evidence?.manifestUrl;
  if (typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha) && manifestUrl) {
    assertSafeGitHubUrl(manifestUrl);
    return `[\`${sha.slice(0, 8)}\`](${manifestUrl})`;
  }
  return '—';
}

function sortPlugins(plugins) {
  return [...plugins].sort((a, b) => a.id.localeCompare(b.id));
}

function assertValidPluginRepo(plugin) {
  if (!isValidRepoSlug(plugin.repo)) {
    throw new Error(`Invalid repository slug in registry: ${String(plugin.repo)}`);
  }
  assertSafeGitHubUrl(plugin.repoUrl);
}

export function renderCompatiblePluginsPage(pluginsDoc, lang = 'en') {
  const isZh = lang === 'zh';
  const sorted = sortPlugins(pluginsDoc.plugins ?? []);
  const verified = sorted.filter((p) => p.status === 'verified');
  const discovered = sorted.filter((p) => p.status === 'discovered');
  const rejected = sorted.filter((p) => p.status === 'rejected');
  const stale = sorted.filter((p) => p.status === 'stale');

  const lines = [];
  if (isZh) {
    lines.push('# 兼容插件目录');
    lines.push('');
    lines.push('[English](./compatible-plugins.md) · **简体中文**');
    lines.push('');
    lines.push('本目录由 `registry/plugins.json` 自动生成，记录具备可验证公开证据的 DSH 插件 `dsh.dataDirs` 静态校验结果。');
    lines.push('');
    lines.push('> **静态校验边界声明**：`verified` 仅代表插件默认分支 `package.json` 通过了 JSON Schema 与第二层静态语义校验，**不代表**已通过真实端到端备份、恢复或运行时安全测试（`endToEndTested: false`）。');
    lines.push('');
    lines.push(`## 1. 已通过静态验证（${verified.length}）`);
    lines.push('');
    if (verified.length === 0) {
      lines.push('*当前暂无已验证插件。*');
    } else {
      lines.push('| 插件包名 | 仓库 | Manifest 路径 | 协议版本 | 区域数 | 最新 Tag | Commit | 验证日期 |');
      lines.push('|---|---|---|---|---:|---|---|---|');
      for (const p of verified) {
        assertValidPluginRepo(p);
        const pkgName = p.packageName ? `\`${escapeMarkdownCell(p.packageName, 214)}\`` : '—';
        const repoCell = `[\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl})`;
        const manifestPath = `\`${escapeMarkdownCell(p.evidence.manifestPath, 256)}\``;
        const version = `\`v${p.protocolVersion}\``;
        const tag = p.evidence.latestTag ? `\`${escapeMarkdownCell(p.evidence.latestTag, 64)}\`` : '—';
        lines.push(`| ${pkgName} | ${repoCell} | ${manifestPath} | ${version} | ${p.areaCount} | ${tag} | ${formatCommitLink(p)} | ${formatDate(p.evidence.verifiedAt)} |`);
      }
    }
    lines.push('');
    lines.push(`## 2. 已发现 / 待接入（${discovered.length}）`);
    lines.push('');
    if (discovered.length === 0) {
      lines.push('*当前无待接入候选。*');
    } else {
      lines.push('| 仓库 | Manifest 路径 | 跟踪链接 | 检查 Commit | 说明 |');
      lines.push('|---|---|---|---|---|');
      for (const p of discovered) {
        assertValidPluginRepo(p);
        const repoCell = `[\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl})`;
        const manifestPath = `\`${escapeMarkdownCell(p.evidence.manifestPath, 256)}\``;
        const track = p.evidence.trackingUrl ? `[Tracking](${assertSafeGitHubUrl(p.evidence.trackingUrl)})` : '—';
        lines.push(`| ${repoCell} | ${manifestPath} | ${track} | ${formatCommitLink(p)} | 默认分支尚未声明 \`dsh.dataDirs\` |`);
      }
    }
    lines.push('');
    lines.push(`## 3. 未通过静态验证（${rejected.length}）`);
    lines.push('');
    if (rejected.length === 0) {
      lines.push('*当前无未通过插件。*');
    } else {
      lines.push('| 仓库 | Manifest 路径 | 错误码 | 上次通过 |');
      lines.push('|---|---|---|---|');
      for (const p of rejected) {
        assertValidPluginRepo(p);
        const codes = p.errors.map((e) => `\`${escapeMarkdownCell(e.code, 64)}\``).join(', ') || '—';
        const lastOk = p.lastVerified ? `\`v${p.lastVerified.protocolVersion}\` (${formatDate(p.lastVerified.verifiedAt)})` : '—';
        lines.push(`| [\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl}) | \`${escapeMarkdownCell(p.evidence.manifestPath, 256)}\` | ${codes} | ${lastOk} |`);
      }
    }
    lines.push('');
    lines.push(`## 4. 陈旧 / 暂无法确认（${stale.length}）`);
    lines.push('');
    if (stale.length === 0) {
      lines.push('*当前无陈旧记录。*');
    } else {
      lines.push('| 仓库 | 原因 | 上次通过版本 | 上次通过时间 |');
      lines.push('|---|---|---|---|');
      for (const p of stale) {
        assertValidPluginRepo(p);
        const last = p.lastVerified;
        lines.push(`| [\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl}) | \`${escapeMarkdownCell(p.staleReason, 64)}\` | \`v${last.protocolVersion}\` | ${formatDate(last.verifiedAt)} |`);
      }
    }
    lines.push('');
    lines.push('## 5. 登记你的插件');
    lines.push('');
    lines.push('请按 [`CONTRIBUTING.md`](../CONTRIBUTING.md) 提交 PR 更新 `registry/sources.json`（确认先通过 `npx dsh-data-dirs validate` 校验）。');
  } else {
    lines.push('# Compatible Plugins Registry');
    lines.push('');
    lines.push('**English** · [简体中文](./compatible-plugins.zh-CN.md)');
    lines.push('');
    lines.push('This registry is auto-generated from `registry/plugins.json` and records static validation results for DSH plugins with verifiable public repository evidence.');
    lines.push('');
    lines.push('> **Static Validation Disclaimer**: `verified` means only that the default branch `package.json` passed JSON Schema and Layer 2 static semantic checks. It does **not** certify end-to-end backup, restore, or runtime safety testing (`endToEndTested: false`).');
    lines.push('');
    lines.push(`## 1. Verified — Static Only (${verified.length})`);
    lines.push('');
    if (verified.length === 0) {
      lines.push('*No verified plugins currently listed.*');
    } else {
      lines.push('| Package | Repository | Manifest | Protocol | Areas | Latest Tag | Commit | Verified |');
      lines.push('|---|---|---|---|---:|---|---|---|');
      for (const p of verified) {
        assertValidPluginRepo(p);
        const pkgName = p.packageName ? `\`${escapeMarkdownCell(p.packageName, 214)}\`` : '—';
        const repoCell = `[\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl})`;
        const manifestPath = `\`${escapeMarkdownCell(p.evidence.manifestPath, 256)}\``;
        const version = `\`v${p.protocolVersion}\``;
        const tag = p.evidence.latestTag ? `\`${escapeMarkdownCell(p.evidence.latestTag, 64)}\`` : '—';
        lines.push(`| ${pkgName} | ${repoCell} | ${manifestPath} | ${version} | ${p.areaCount} | ${tag} | ${formatCommitLink(p)} | ${formatDate(p.evidence.verifiedAt)} |`);
      }
    }
    lines.push('');
    lines.push(`## 2. Discovered / Pending Adoption (${discovered.length})`);
    lines.push('');
    if (discovered.length === 0) {
      lines.push('*No discovered candidates currently pending.*');
    } else {
      lines.push('| Repository | Manifest | Tracking | Checked Commit | Notes |');
      lines.push('|---|---|---|---|---|');
      for (const p of discovered) {
        assertValidPluginRepo(p);
        const repoCell = `[\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl})`;
        const manifestPath = `\`${escapeMarkdownCell(p.evidence.manifestPath, 256)}\``;
        const track = p.evidence.trackingUrl ? `[Tracking](${assertSafeGitHubUrl(p.evidence.trackingUrl)})` : '—';
        lines.push(`| ${repoCell} | ${manifestPath} | ${track} | ${formatCommitLink(p)} | Default branch does not yet declare \`dsh.dataDirs\` |`);
      }
    }
    lines.push('');
    lines.push(`## 3. Rejected — Validation Failed (${rejected.length})`);
    lines.push('');
    if (rejected.length === 0) {
      lines.push('*No rejected plugins currently listed.*');
    } else {
      lines.push('| Repository | Manifest | Error Codes | Last Verified |');
      lines.push('|---|---|---|---|');
      for (const p of rejected) {
        assertValidPluginRepo(p);
        const codes = p.errors.map((e) => `\`${escapeMarkdownCell(e.code, 64)}\``).join(', ') || '—';
        const lastOk = p.lastVerified ? `\`v${p.lastVerified.protocolVersion}\` (${formatDate(p.lastVerified.verifiedAt)})` : '—';
        lines.push(`| [\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl}) | \`${escapeMarkdownCell(p.evidence.manifestPath, 256)}\` | ${codes} | ${lastOk} |`);
      }
    }
    lines.push('');
    lines.push(`## 4. Stale / Unverifiable (${stale.length})`);
    lines.push('');
    if (stale.length === 0) {
      lines.push('*No stale entries currently listed.*');
    } else {
      lines.push('| Repository | Reason | Last Protocol | Last Verified |');
      lines.push('|---|---|---|---|');
      for (const p of stale) {
        assertValidPluginRepo(p);
        const last = p.lastVerified;
        lines.push(`| [\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl}) | \`${escapeMarkdownCell(p.staleReason, 64)}\` | \`v${last.protocolVersion}\` | ${formatDate(last.verifiedAt)} |`);
      }
    }
    lines.push('');
    lines.push('## 5. Registering Your Plugin');
    lines.push('');
    lines.push('Open a PR updating `registry/sources.json` following [`CONTRIBUTING.md`](../CONTRIBUTING.md) after passing `npx dsh-data-dirs validate`.');
  }
  lines.push('');
  return lines.join('\n');
}

export function renderReadmeRegistryBlock(pluginsDoc, lang = 'en') {
  const isZh = lang === 'zh';
  const verified = sortPlugins(pluginsDoc.plugins ?? []).filter((p) => p.status === 'verified');
  const shown = verified.length > 25 ? verified.slice(0, 15) : verified;
  const lines = [START_MARKER];

  if (isZh) {
    lines.push('> 静态校验仅确认 `package.json` 语法与静态协议规则合规，**不代表**已完成端到端备份、恢复或运行时安全测试。');
    lines.push('');
    if (shown.length === 0) {
      lines.push('*当前暂无已通过静态验证的插件。*');
    } else {
      lines.push('| 插件 | 仓库 | 协议版本 | 区域数 | 状态 |');
      lines.push('|---|---|---|---:|---|');
      for (const p of shown) {
        assertValidPluginRepo(p);
        const pkgName = p.packageName ? `\`${escapeMarkdownCell(p.packageName, 214)}\`` : '—';
        lines.push(`| ${pkgName} | [\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl}) | \`v${p.protocolVersion}\` | ${p.areaCount} | 静态已验证 |`);
      }
    }
    lines.push('');
    lines.push(`共 **${verified.length}** 个静态已验证插件；完整名单与验证证据见 [\`ecosystem/compatible-plugins.zh-CN.md\`](./ecosystem/compatible-plugins.zh-CN.md)。`);
  } else {
    lines.push('> Static validation checks `package.json` syntax and static protocol rules only. It does **not** certify end-to-end backup, restore, or runtime safety testing.');
    lines.push('');
    if (shown.length === 0) {
      lines.push('*No statically verified plugins currently listed.*');
    } else {
      lines.push('| Plugin | Repository | Protocol | Areas | Status |');
      lines.push('|---|---|---|---:|---|');
      for (const p of shown) {
        assertValidPluginRepo(p);
        const pkgName = p.packageName ? `\`${escapeMarkdownCell(p.packageName, 214)}\`` : '—';
        lines.push(`| ${pkgName} | [\`${escapeMarkdownCell(p.repo, 200)}\`](${p.repoUrl}) | \`v${p.protocolVersion}\` | ${p.areaCount} | Static Verified |`);
      }
    }
    lines.push('');
    lines.push(`**${verified.length}** statically verified plugin(s); see full list and evidence in [\`ecosystem/compatible-plugins.md\`](./ecosystem/compatible-plugins.md).`);
  }

  lines.push(END_MARKER);
  return lines.join('\n');
}

export function replaceReadmeRegistrySection(readmeText, renderedBlock) {
  const markerErr = validateRegistryMarkers(readmeText);
  if (markerErr !== null) {
    throw new Error(`Invalid README Registry markers: ${markerErr}`);
  }
  const startIdx = readmeText.indexOf(START_MARKER);
  const endIdx = readmeText.indexOf(END_MARKER) + END_MARKER.length;
  return `${readmeText.slice(0, startIdx)}${renderedBlock}${readmeText.slice(endIdx)}`;
}

/**
 * Generates and validates all 4 output files completely in memory before touching disk.
 */
export function renderAllTargets(pluginsDoc, { enReadmeText, zhReadmeText, targets = DEFAULT_TARGETS }) {
  const enCatalog = renderCompatiblePluginsPage(pluginsDoc, 'en');
  const zhCatalog = renderCompatiblePluginsPage(pluginsDoc, 'zh');
  if (!hasLanguageSwitcherLink(enCatalog, 'compatible-plugins.zh-CN.md')) {
    throw new Error('Rendered English catalog missing link to compatible-plugins.zh-CN.md');
  }
  if (!hasLanguageSwitcherLink(zhCatalog, 'compatible-plugins.md')) {
    throw new Error('Rendered Chinese catalog missing link to compatible-plugins.md');
  }
  const enReadme = replaceReadmeRegistrySection(enReadmeText, renderReadmeRegistryBlock(pluginsDoc, 'en'));
  const zhReadme = replaceReadmeRegistrySection(zhReadmeText, renderReadmeRegistryBlock(pluginsDoc, 'zh'));

  return [
    { path: targets.enCatalog, content: Buffer.from(enCatalog, 'utf8') },
    { path: targets.zhCatalog, content: Buffer.from(zhCatalog, 'utf8') },
    { path: targets.enReadme, content: Buffer.from(enReadme, 'utf8') },
    { path: targets.zhReadme, content: Buffer.from(zhReadme, 'utf8') },
  ];
}

/**
 * Writes multiple validated target files sequentially using same-dir temp file + atomic rename,
 * with best-effort reverse rollback on failure.
 *
 * NOTE: This does NOT provide true multi-file transactional atomicity. If rollback itself fails,
 * the thrown error explicitly lists every file path requiring manual recovery.
 */
export function applyRenderedOutputs(outputs, { fsOps = fs } = {}) {
  const snapshots = new Map();
  const changed = [];

  for (const out of outputs) {
    if (fsOps.existsSync(out.path)) {
      const orig = fsOps.readFileSync(out.path);
      snapshots.set(out.path, orig);
      if (!orig.equals(out.content)) {
        changed.push(out);
      }
    } else {
      snapshots.set(out.path, null);
      changed.push(out);
    }
  }

  if (changed.length === 0) {
    return { updated: [], skipped: outputs.map((o) => o.path) };
  }

  const replaced = [];
  let writeIdx = 0;
  try {
    for (writeIdx = 0; writeIdx < changed.length; writeIdx += 1) {
      const out = changed[writeIdx];
      fsOps.mkdirSync(path.dirname(out.path), { recursive: true });
      const tmpPath = `${out.path}.tmp.${process.pid}.${writeIdx}`;
      try {
        fsOps.writeFileSync(tmpPath, out.content);
        fsOps.renameSync(tmpPath, out.path);
        replaced.push(out.path);
      } catch (innerErr) {
        try {
          if (fsOps.existsSync(tmpPath)) fsOps.unlinkSync(tmpPath);
        } catch {
          // ignore temp cleanup failure
        }
        throw innerErr;
      }
    }
    return { updated: replaced, skipped: outputs.filter((o) => !replaced.includes(o.path)).map((o) => o.path) };
  } catch (writeErr) {
    const rollbackFailures = [];
    for (let i = replaced.length - 1; i >= 0; i -= 1) {
      const targetPath = replaced[i];
      const orig = snapshots.get(targetPath);
      try {
        if (orig === null) {
          if (fsOps.existsSync(targetPath)) fsOps.unlinkSync(targetPath);
        } else {
          const rbTmp = `${targetPath}.rollback.${process.pid}.${i}`;
          try {
            fsOps.writeFileSync(rbTmp, orig);
            fsOps.renameSync(rbTmp, targetPath);
          } catch (rbWriteErr) {
            try {
              if (fsOps.existsSync(rbTmp)) fsOps.unlinkSync(rbTmp);
            } catch {
              // ignore rollback temp cleanup failure
            }
            throw rbWriteErr;
          }
        }
      } catch (rbErr) {
        rollbackFailures.push({ path: targetPath, message: rbErr instanceof Error ? rbErr.message : String(rbErr) });
      }
    }

    const cause = writeErr instanceof Error ? writeErr.message : String(writeErr);
    if (rollbackFailures.length > 0) {
      const list = rollbackFailures.map((f) => `${f.path} (${f.message})`).join(', ');
      const err = new Error(
        `Multi-file render failed (${cause}); automatic rollback FAILED for: ${list}. Manual recovery required.`,
      );
      err.rollbackFailures = rollbackFailures;
      throw err;
    }
    const err = new Error(
      `Multi-file render failed (${cause}); all ${replaced.length} previously replaced file(s) were rolled back.`,
    );
    err.rollbackFailures = [];
    throw err;
  }
}

export function runRender({
  pluginsPath = DEFAULT_PLUGINS_PATH,
  targets = DEFAULT_TARGETS,
  check = false,
} = {}) {
  const pluginsDoc = JSON.parse(fs.readFileSync(pluginsPath, 'utf8'));
  const enReadmeText = fs.readFileSync(targets.enReadme, 'utf8');
  const zhReadmeText = fs.readFileSync(targets.zhReadme, 'utf8');
  const outputs = renderAllTargets(pluginsDoc, { enReadmeText, zhReadmeText, targets });

  if (check) {
    const drifted = [];
    for (const out of outputs) {
      if (!fs.existsSync(out.path) || !fs.readFileSync(out.path).equals(out.content)) {
        drifted.push(out.path);
      }
    }
    return { ok: drifted.length === 0, drifted };
  }

  const applied = applyRenderedOutputs(outputs);
  return { ok: true, ...applied };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const res = runRender({ check });
  if (check) {
    if (!res.ok) {
      for (const f of res.drifted) {
        process.stderr.write(`DRIFT: ${f}\n`);
      }
      process.exit(1);
    }
    process.stdout.write('OK: rendered registry files are up to date.\n');
  } else {
    process.stdout.write(`OK: rendered (${res.updated.length} updated, ${res.skipped.length} unchanged).\n`);
  }
}
