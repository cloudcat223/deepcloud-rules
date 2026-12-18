'use strict';

const fs = require('fs');
const path = require('path');

const ALLOWED_DOMAINS = new Set(['tvbox', 'catvod', 'hiker', 'python', 'runtime_env']);

function validateBootstrapDirectory(rootDir) {
  const issues = [];
  const bootstrapDir = path.join(rootDir, 'bootstrap');
  if (!fs.existsSync(bootstrapDir)) return issues;

  const manifestPath = path.join(bootstrapDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return ['[bootstrap] 存在 bootstrap/ 目录但缺少 manifest.json'];
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    return [`[bootstrap/manifest.json] JSON 解析失败: ${err.message}`];
  }

  if (!Array.isArray(manifest.sections) || manifest.sections.length === 0) {
    issues.push('[bootstrap/manifest.json] sections 必须为非空数组');
    return issues;
  }

  for (const sec of manifest.sections) {
    if (!sec || !ALLOWED_DOMAINS.has(sec.id)) {
      issues.push(`[bootstrap/manifest.json] 非法板块 id: ${sec && sec.id}`);
      continue;
    }
    const rel = String(sec.manifestPath || '').trim();
    const subPath = path.join(bootstrapDir, rel);
    if (!rel || !fs.existsSync(subPath)) {
      issues.push(`[bootstrap] 缺少子清单文件: ${rel}`);
      continue;
    }
    let sub;
    try {
      sub = JSON.parse(fs.readFileSync(subPath, 'utf8'));
    } catch (err) {
      issues.push(`[bootstrap/${rel}] JSON 解析失败: ${err.message}`);
      continue;
    }
    if (!Array.isArray(sub.items)) {
      issues.push(`[bootstrap/${rel}] items 必须为数组`);
      continue;
    }
    for (const [idx, item] of sub.items.entries()) {
      if (!item || typeof item !== 'object') {
        issues.push(`[bootstrap/${rel}] items[${idx}] 必须为对象`);
        continue;
      }
      if (!String(item.id || '').trim() || !String(item.title || '').trim()) {
        issues.push(`[bootstrap/${rel}] items[${idx}] 缺少 id 或 title`);
      }
      if (item.sha256 && !/^[a-fA-F0-9]{64}$/.test(String(item.sha256))) {
        issues.push(`[bootstrap/${rel}] items[${idx}] sha256 格式不合法`);
      }
      if (sec.id === 'python' && item.scriptPath) {
        const scriptFile = path.join(bootstrapDir, 'python', String(item.scriptPath));
        if (!fs.existsSync(scriptFile)) {
          issues.push(`[bootstrap/${rel}] items[${idx}] 找不到脚本文件: ${item.scriptPath}`);
        }
      }
    }
  }
  return issues;
}

module.exports = { validateBootstrapDirectory };
