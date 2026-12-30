'use strict';

const crypto = require('crypto');

const ALLOWED_CATEGORIES = [
  'video',
  'short_drama',
  'audio',
  'audiobook',
  'capability',
  'comic',
  'crawler',
  'tool',
];

const ALLOWED_PASTE_HOSTS = new Set(['pasteme.tyrantg.com', 'cmd.im']);
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
const VERSION_REGEX = /^v?(?:\d+|\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)$/;

function cleanAscii(input, fallback) {
  return (
    String(input || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  );
}

function buildSafeRuleSlug(category, title, author) {
  const baseTitle = cleanAscii(title, 'rule');
  let titlePart = baseTitle;
  if (baseTitle === 'rule' || /[^\x00-\x7F]/.test(String(title || ''))) {
    const hash = crypto
      .createHash('sha256')
      .update(`${category}:${String(title || '').trim()}`)
      .digest('hex')
      .slice(0, 6);
    titlePart = `${baseTitle}-${hash}`;
  }
  return `${titlePart}-${cleanAscii(author, 'author')}`;
}

function sanitizeText(raw, fallback, maxLen = 120) {
  const cleaned = String(raw || '')
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/["'`]/g, '')
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function normalizeVersion(raw) {
  const s = String(raw ?? '').trim().replace(/^v/i, '');
  if (!s || !VERSION_REGEX.test(s)) return null;
  return /^\d+$/.test(s) ? Number(s) : s;
}

function isAllowedPayloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && ALLOWED_PASTE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

async function fetchPayloadFromUrl(rawUrl, fetchImpl = globalThis.fetch) {
  if (!isAllowedPayloadUrl(rawUrl)) {
    throw new Error(`不受信任的载荷 URL 域名: ${rawUrl}`);
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('当前运行时不支持 fetch');
  }
  const res = await fetchImpl(rawUrl, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    throw new Error(`拉取载荷失败 (HTTP ${res.status})`);
  }
  const text = await res.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_PAYLOAD_BYTES) {
    throw new Error('载荷超过 2MB 上限');
  }
  // pasteme API 包装格式: { result_code: "SUCCESS", data: { content: "..." } }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data.content === 'string') {
      return parsed.data.content;
    }
  } catch {}
  return text;
}

function extractIssueMetadata(issue) {
  const body = String(issue?.body || '');
  const titleMatch = body.match(/\*\*规则名称\*\*\s*[:：]\s*(.+)/i);
  const categoryMatch = body.match(/\*\*分类\*\*\s*[:：]\s*(.+)/i);
  const versionMatch = body.match(/\*\*版本\*\*\s*[:：]\s*(.+)/i);
  const authorMatch = body.match(/\*\*作者(?:\/贡献者)?\*\*\s*[:：]\s*(.+)/i);
  const descMatch = body.match(/\*\*更新说明\*\*\s*[:：]\s*(.+)/i);
  const payloadUrlMatch = body.match(/\*\*规则载荷来源\*\*\s*[:：]\s*(\S+)/i);
  const jsonBlockMatch = body.match(/```json\s*([\s\S]*?)\s*```/i);

  const rawCategory = categoryMatch ? categoryMatch[1].trim().toLowerCase() : '';
  return {
    titleRaw: titleMatch ? titleMatch[1].trim() : '',
    category: ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : 'tool',
    categoryValid: !rawCategory || ALLOWED_CATEGORIES.includes(rawCategory),
    versionRaw: versionMatch ? versionMatch[1].trim() : '',
    authorRaw: authorMatch ? authorMatch[1].trim() : '',
    description: sanitizeText(descMatch ? descMatch[1] : '', '社区用户贡献规则', 240),
    payloadUrl: payloadUrlMatch ? payloadUrlMatch[1].trim() : '',
    jsonBlock: jsonBlockMatch ? jsonBlockMatch[1] : '',
  };
}

async function parseIssueSubmission(issue, options = {}) {
  const meta = extractIssueMetadata(issue);
  let rawJson = meta.jsonBlock;
  if ((!rawJson || rawJson.trim() === '{}' || rawJson.trim() === '') && meta.payloadUrl) {
    rawJson = await fetchPayloadFromUrl(meta.payloadUrl, options.fetchImpl);
  }
  if (!rawJson || !rawJson.trim()) {
    return { ok: false, error: '未能从 Issue 正文中提取到合法的 ```json ... ``` 代码块或受信任的规则载荷来源 URL。' };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return { ok: false, error: `JSON 格式校验未通过: ${err.message}` };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '规则 JSON 必须是对象' };
  }

  const actualRule = parsed.ruleData && typeof parsed.ruleData === 'object' ? parsed.ruleData : parsed;
  if (Object.keys(actualRule).length === 0) {
    return { ok: false, error: '规则 JSON 不能为空对象 `{}`' };
  }

  const isDeepApp = actualRule.kind === 'DeepApp' && actualRule.app && typeof actualRule.app === 'object';
  const ruleTitle = sanitizeText(
    meta.titleRaw || actualRule.title || actualRule.name || (isDeepApp ? actualRule.app.name : ''),
    'custom-rule',
    80
  );
  const author = sanitizeText(
    meta.authorRaw || actualRule.author || (isDeepApp ? actualRule.app.author : '') || issue?.user?.login || 'community',
    'community',
    64
  );

  const normalizedVer = normalizeVersion(meta.versionRaw || actualRule.version || (isDeepApp ? actualRule.app.version : '1.0.0'));
  if (normalizedVer === null) {
    return { ok: false, error: `版本号格式不合法: ${meta.versionRaw || actualRule.version}` };
  }
  if (!isDeepApp) {
    actualRule.version = normalizedVer;
  }

  const slug = buildSafeRuleSlug(meta.category, ruleTitle, author);
  const issueNum = Number(issue?.number);
  if (!Number.isInteger(issueNum) || issueNum <= 0) {
    return { ok: false, error: '无效的 Issue 编号' };
  }

  return {
    ok: true,
    category: meta.category,
    slug,
    branchName: `bot/issue-${issueNum}`,
    ruleTitle,
    author,
    version: String(normalizedVer),
    description: meta.description,
    ruleData: actualRule,
    metaData: {
      title: ruleTitle,
      author,
      version: String(normalizedVer),
      category: meta.category,
      description: meta.description,
      updatedAt: (options.now || new Date()).toISOString().split('T')[0],
      contributedBy: sanitizeText(issue?.user?.login || '', 'community', 64),
      issueNumber: issueNum,
    },
  };
}

module.exports = {
  ALLOWED_CATEGORIES,
  ALLOWED_PASTE_HOSTS,
  VERSION_REGEX,
  buildSafeRuleSlug,
  normalizeVersion,
  isAllowedPayloadUrl,
  parseIssueSubmission,
};
