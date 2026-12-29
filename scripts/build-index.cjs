/* eslint-disable no-console */
/**
 * 自动构建全量规则索引、分分类索引与历史版本静态归档构建器 (build-index.cjs)
 *
 * 1. 遍历 rules/ 目录输出根目录 rules-index.json 与 indexes/<category>.json；
 * 2. 自动为每条规则的 (version, contentHash) 归档只读快照至 history/<cat>/<slug>/v<ver>.json；
 * 3. 输出 recommendTier (core/recommended/standard)、sortOrder 与 versions[] 供应用市场引导与版本回滚使用。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT_DIR, 'rules');
const INDEXES_DIR = path.join(ROOT_DIR, 'indexes');
const HISTORY_DIR = path.join(ROOT_DIR, 'history');
const OUTPUT_INDEX = path.join(ROOT_DIR, 'rules-index.json');
const REPO_RAW_BASE = 'https://fastly.jsdelivr.net/gh/cloudcat223/deepcloud-rules@main';
const CATEGORIES = ['audio', 'audiobook', 'capability', 'comic', 'crawler', 'short_drama', 'tool', 'video'];

function computeHash(raw) {
  return crypto.createHash('sha256').update(String(raw).replace(/\r\n/g, '\n'), 'utf8').digest('hex').slice(0, 12);
}

function sanitizeVersion(v) {
  return String(v || '1.0.0').trim().replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function archiveVersionSnapshot({ catName, slug, version, contentHash, updatedAt, notes, rawContent }) {
  const relDir = `history/${catName}/${slug}`;
  const dir = path.join(HISTORY_DIR, catName, slug);
  fs.mkdirSync(dir, { recursive: true });
  const manifestPath = path.join(dir, 'manifest.json');
  let manifest = { versions: [] };
  if (fs.existsSync(manifestPath)) {
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch {}
  }
  const existing = Array.isArray(manifest.versions) ? manifest.versions : [];
  const safeVer = sanitizeVersion(version);
  let targetFile = `v${safeVer}.json`;
  const hitSameVer = existing.find((item) => item.version === String(version));
  if (hitSameVer && hitSameVer.contentHash === contentHash && fs.existsSync(path.join(dir, hitSameVer.file))) {
    return existing.map((v) => ({
      version: v.version, contentHash: v.contentHash, updatedAt: v.updatedAt,
      notes: v.notes || undefined, ruleUrl: `${REPO_RAW_BASE}/${relDir}/${v.file}`,
    }));
  }
  if (hitSameVer && hitSameVer.contentHash !== contentHash) {
    targetFile = `v${safeVer}-${contentHash.slice(0, 6)}.json`;
  }
  fs.writeFileSync(path.join(dir, targetFile), rawContent, 'utf8');
  const next = [
    { version: String(version), contentHash, updatedAt, notes: notes || undefined, file: targetFile },
    ...existing.filter((item) => item.file !== targetFile),
  ];
  fs.writeFileSync(manifestPath, JSON.stringify({ id: `${catName}:${slug}`, versions: next }, null, 2) + '\n', 'utf8');
  return next.map((v) => ({
    version: v.version, contentHash: v.contentHash, updatedAt: v.updatedAt,
    notes: v.notes || undefined, ruleUrl: `${REPO_RAW_BASE}/${relDir}/${v.file}`,
  }));
}

function buildIndex() {
  const allRules = [];
  fs.mkdirSync(INDEXES_DIR, { recursive: true });
  if (!fs.existsSync(RULES_DIR)) {
    fs.writeFileSync(OUTPUT_INDEX, JSON.stringify({ version: '1.0.0', total: 0, updatedAt: new Date().toISOString(), rules: [] }, null, 2));
    return;
  }
  for (const cat of fs.readdirSync(RULES_DIR, { withFileTypes: true })) {
    if (!cat.isDirectory()) continue;
    const catPath = path.join(RULES_DIR, cat.name);
    for (const ruleDir of fs.readdirSync(catPath, { withFileTypes: true })) {
      if (!ruleDir.isDirectory()) continue;
      const slug = ruleDir.name;
      const fullPath = path.join(catPath, slug);
      const ruleJsonPath = path.join(fullPath, 'rule.json');
      if (!fs.existsSync(ruleJsonPath)) continue;
      const rawRuleText = fs.readFileSync(ruleJsonPath, 'utf8');
      let ruleData;
      try { ruleData = JSON.parse(rawRuleText); } catch { continue; }
      const metaJsonPath = path.join(fullPath, 'meta.json');
      let metaData = {};
      if (fs.existsSync(metaJsonPath)) {
        try { metaData = JSON.parse(fs.readFileSync(metaJsonPath, 'utf8')); } catch {}
      }
      if (metaData.hiddenInIndex === true) continue;
      const isDeepApp = ruleData.kind === 'DeepApp' && ruleData.app && typeof ruleData.app === 'object';
      const id = `${cat.name}:${slug}`;
      const title = ruleData.title || ruleData.name || (isDeepApp ? ruleData.app.name : '') || slug;
      const author = ruleData.author || (isDeepApp ? ruleData.app.author : '') || metaData.author || '社区贡献';
      const version = String(ruleData.version ?? (isDeepApp ? ruleData.app.version : undefined) ?? metaData.version ?? '1.0.0');
      const updatedAt = metaData.updatedAt || new Date().toISOString().split('T')[0];
      const description = metaData.description || (isDeepApp ? ruleData.app.description : '') || 'DeepCloud 社区规则';
      const contentHash = computeHash(rawRuleText);
      const category = String(metaData.category || cat.name).trim();
      const capabilityBase = metaData.capabilityBase === true || category === 'capability';
      const rawHidden = typeof metaData.hiddenInLauncher === 'boolean'
        ? metaData.hiddenInLauncher
        : (isDeepApp && typeof ruleData.app?.hiddenInLauncher === 'boolean'
          ? ruleData.app.hiddenInLauncher
          : (typeof ruleData.hiddenInLauncher === 'boolean' ? ruleData.hiddenInLauncher : undefined));
      const rawReplaces = metaData.replaces ?? (isDeepApp ? ruleData.replaces : undefined);
      const rawCompat = metaData.compatibility && typeof metaData.compatibility === 'object' ? { ...(ruleData.compatibility && typeof ruleData.compatibility === 'object' ? ruleData.compatibility : {}), ...metaData.compatibility } : (ruleData.compatibility && typeof ruleData.compatibility === 'object' ? ruleData.compatibility : undefined);
      const compatibility = rawCompat && Object.keys(rawCompat).length ? rawCompat : undefined;
      const replacesList = Array.isArray(rawReplaces)
        ? rawReplaces.map((v) => String(v || '').trim()).filter(Boolean)
        : (rawReplaces && typeof rawReplaces === 'object' ? Object.keys(rawReplaces).map((k) => k.trim()).filter(Boolean) : []);
      const removeReplaced = metaData.removeReplaced === true || ruleData.removeReplaced === true;
      const versions = archiveVersionSnapshot({
        catName: cat.name, slug, version, contentHash, updatedAt, notes: metaData.releaseNotes || description, rawContent: rawRuleText,
      });
      allRules.push({
        id, name: title, title, author, version, category, description,
        icon: metaData.icon || ruleData.icon || undefined,
        sourceType: 'community',
        assetKind: isDeepApp ? 'deep_app' : (cat.name === 'crawler' ? 'scraper_spec' : 'hiker_rule'),
        engine: isDeepApp ? 'deep-dsl-v1' : undefined,
        recommendTier: metaData.recommendTier || 'standard',
        sortOrder: Number.isFinite(Number(metaData.sortOrder)) ? Number(metaData.sortOrder) : 500,
        capabilityBase: capabilityBase ? true : undefined,
        hiddenInLauncher: rawHidden,
        compatibility,
        replaces: replacesList.length ? replacesList : undefined,
        removeReplaced: (replacesList.length && removeReplaced) ? true : undefined,
        roles: isDeepApp && Array.isArray(ruleData.roles) && ruleData.roles.length ? ruleData.roles : undefined,
        protocols: isDeepApp && Array.isArray(ruleData.protocols) && ruleData.protocols.length ? ruleData.protocols : undefined,
        contentHash,
        ruleUrl: `${REPO_RAW_BASE}/rules/${cat.name}/${slug}/rule.json`,
        versions,
        updatedAt,
        installStatus: 'available',
      });
    }
  }
  allRules.sort((a, b) => (a.sortOrder - b.sortOrder) || a.id.localeCompare(b.id));
  const updatedAt = new Date().toISOString();
  fs.writeFileSync(OUTPUT_INDEX, JSON.stringify({ version: '1.0.0', total: allRules.length, updatedAt, rules: allRules }, null, 2) + '\n', 'utf8');
  for (const catName of CATEGORIES) {
    const sub = allRules.filter((r) => r.category === catName);
    fs.writeFileSync(path.join(INDEXES_DIR, `${catName}.json`), JSON.stringify({ category: catName, total: sub.length, updatedAt, rules: sub }, null, 2) + '\n', 'utf8');
  }
  console.log(`✔ [BuildIndex] 成功构建 rules-index.json 与分分类索引，共收录 ${allRules.length} 个规则（含历史版本归档）`);
}

buildIndex();
