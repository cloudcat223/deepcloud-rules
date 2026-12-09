/* eslint-disable no-console */
/**
 * 自动构建全量规则索引构建器 (build-index.cjs)
 *
 * 遍历 rules/ 目录，编译输出格式化 rules-index.json，
 * 供 DeepCloud 客户端及 jsDelivr / GitHub Pages CDN 极速分发。
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT_DIR, 'rules');
const OUTPUT_INDEX = path.join(ROOT_DIR, 'rules-index.json');

const REPO_RAW_BASE = 'https://fastly.jsdelivr.net/gh/cloudcat223/deepcloud-rules@main';

function buildIndex() {
  const allRules = [];

  if (!fs.existsSync(RULES_DIR)) {
    console.warn('rules/ 目录不存在，生成空索引');
    fs.writeFileSync(OUTPUT_INDEX, JSON.stringify({ version: '1.0.0', updatedAt: new Date().toISOString(), rules: [] }, null, 2));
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
      const metaJsonPath = path.join(fullPath, 'meta.json');

      if (!fs.existsSync(ruleJsonPath)) continue;

      let ruleData = {};
      try {
        ruleData = JSON.parse(fs.readFileSync(ruleJsonPath, 'utf8'));
      } catch {
        continue;
      }

      let metaData = {};
      if (fs.existsSync(metaJsonPath)) {
        try {
          metaData = JSON.parse(fs.readFileSync(metaJsonPath, 'utf8'));
        } catch {}
      }

      const isDeepApp = ruleData.kind === 'DeepApp' && ruleData.app && typeof ruleData.app === 'object';
      const id = `${cat.name}:${slug}`;
      const title = ruleData.title || ruleData.name || (isDeepApp ? ruleData.app.name : '') || slug;
      const author = ruleData.author || (isDeepApp ? ruleData.app.author : '') || metaData.author || '社区贡献';
      const version = String(ruleData.version ?? (isDeepApp ? ruleData.app.version : undefined) ?? metaData.version ?? '1.0.0');
      const description =
        metaData.description ||
        (isDeepApp ? ruleData.app.description : '') ||
        (ruleData.find_rule ? `海阔视界 ${title} 规则` : 'DeepCloud 社区规则');

      const ruleItem = {
        id,
        name: title,
        title,
        author,
        version,
        category: cat.name,
        description,
        icon: metaData.icon || undefined,
        sourceType: 'community',
        assetKind: isDeepApp ? 'deep_app' : (cat.name === 'crawler' ? 'scraper_spec' : 'hiker_rule'),
        engine: isDeepApp ? 'deep-dsl-v1' : undefined,
        roles: isDeepApp && Array.isArray(ruleData.roles) && ruleData.roles.length ? ruleData.roles : undefined,
        protocols: isDeepApp && Array.isArray(ruleData.protocols) && ruleData.protocols.length ? ruleData.protocols : undefined,
        ruleUrl: `${REPO_RAW_BASE}/rules/${cat.name}/${slug}/rule.json`,
        updatedAt: metaData.updatedAt || new Date().toISOString().split('T')[0],
        installStatus: 'available',
      };

      allRules.push(ruleItem);
    }
  }

  const manifest = {
    version: '1.0.0',
    total: allRules.length,
    updatedAt: new Date().toISOString(),
    rules: allRules,
  };

  fs.writeFileSync(OUTPUT_INDEX, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`✔ [BuildIndex] 成功构建 rules-index.json，共收录 ${allRules.length} 个规则`);
}

buildIndex();
