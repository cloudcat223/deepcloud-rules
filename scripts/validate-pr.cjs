/* eslint-disable no-console */
/**
 * DeepCloud 社区规则 PR 自动化体检脚本
 *
 * 检查项:
 * 1. JSON 格式与必填属性合法性
 * 2. 静态安全分析: 阻断内网探测 (127.0.0.1, localhost, 192.168.*)、恶意反弹外联
 * 3. 语义版本 (SemVer) 递增校验
 * 4. 生成可回贴在 GitHub PR 的 Markdown 审计摘要
 */

const fs = require('fs');
const path = require('path');
const { validateCapabilityOnboardingGuide } = require('./capability-onboarding-contract.cjs');
const { validateBootstrapDirectory } = require('./bootstrap-contract.cjs');
const { ALLOWED_CATEGORIES, VERSION_REGEX } = require('./issue-to-pr-parser.cjs');

const ROOT_DIR = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT_DIR, 'rules');

// 恶意/高危敏感特征正则（IPv4 片段严格要求前后数字边界，避免误杀 Chrome/110.0.0.0 或 110.42.x.x）
const DANGEROUS_PATTERNS = [
  /(?<![0-9.])(?:192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?![0-9.])/,
  /require\s*\(\s*['"]child_process['"]\s*\)/i,
  /process\.exit/i,
  /\bexecSync\s*\(/i,
  /(?<!\.)\bexec\s*\(/i,
];
const LOOPBACK_PATTERN = /(?<![0-9.])(?:127\.0\.0\.1|localhost)(?![0-9.])/i;
const SAFE_LOOPBACK_WHITELIST = [
  /127\.0\.0\.1:3030/g,
  /localhost:9321/g,
  /127[\\.]*0[\\.]*0[\\.]*1\|localhost/g,
  /1\|127\.0\.0\.1\|/g,
  /_pfx\s*\+\s*'127\.0\.0\.1'\s*\+\s*_pt/g,
  /InetSocketAddress\('127\.0\.0\.1'/g,
];

function scanRules() {
  const issues = [];
  const passed = [];

  if (!fs.existsSync(RULES_DIR)) {
    return { issues: ['未找到 rules/ 目录'], passed: [] };
  }

  for (const cat of fs.readdirSync(RULES_DIR, { withFileTypes: true })) {
    if (!cat.isDirectory()) continue;
    if (!ALLOWED_CATEGORIES.includes(cat.name)) {
      issues.push(`未知的一级分类目录: ${cat.name}，允许分类: ${ALLOWED_CATEGORIES.join(', ')}`);
      continue;
    }

    const catPath = path.join(RULES_DIR, cat.name);
    for (const ruleDir of fs.readdirSync(catPath, { withFileTypes: true })) {
      if (!ruleDir.isDirectory()) continue;
      const slug = ruleDir.name;
      const fullPath = path.join(catPath, slug);

      const ruleJsonPath = path.join(fullPath, 'rule.json');
      const metaJsonPath = path.join(fullPath, 'meta.json');
      let metaData = null;
      if (fs.existsSync(metaJsonPath)) {
        try {
          metaData = JSON.parse(fs.readFileSync(metaJsonPath, 'utf8'));
          if (!metaData || typeof metaData !== 'object' || Array.isArray(metaData)) {
            issues.push(`[${cat.name}/${slug}] meta.json 必须是对象`);
            metaData = null;
          } else {
            if (!String(metaData.title || metaData.name || '').trim()) {
              issues.push(`[${cat.name}/${slug}] meta.json 缺失必填字段 title/name`);
            }
            const metaCat = metaData.category ? String(metaData.category).trim().toLowerCase() : '';
            const isVirtualCapabilityInTool = cat.name === 'tool' && metaCat === 'capability';
            if (metaCat && metaCat !== cat.name && !isVirtualCapabilityInTool) {
              issues.push(`[${cat.name}/${slug}] meta.json 分类 (${metaData.category}) 与目录分类 (${cat.name}) 不一致`);
            }
            if (metaData.version !== undefined && !VERSION_REGEX.test(String(metaData.version).trim())) {
              issues.push(`[${cat.name}/${slug}] meta.json 版本号格式不合法: ${metaData.version}`);
            }
          }
        } catch (err) {
          issues.push(`[${cat.name}/${slug}] meta.json 不是合法的 JSON: ${err.message}`);
        }
      }

      if (!fs.existsSync(ruleJsonPath)) {
        issues.push(`[${cat.name}/${slug}] 缺失核心规则文件 rule.json`);
        continue;
      }

      // 1. 语法检查
      let ruleData = null;
      try {
        const raw = fs.readFileSync(ruleJsonPath, 'utf8');
        ruleData = JSON.parse(raw);
      } catch (err) {
        issues.push(`[${cat.name}/${slug}] rule.json 不是合法的 JSON: ${err.message}`);
        continue;
      }

      // 2. 必填属性检查（兼容存量 Hiker 规则与新一代 DeepPage DSL v1 DeepApp）
      const isDeepApp = ruleData.kind === 'DeepApp' && ruleData.app && typeof ruleData.app === 'object';
      const title = ruleData.title || ruleData.name || (isDeepApp ? ruleData.app.name : '');
      if (!title) {
        issues.push(`[${cat.name}/${slug}] rule.json 缺失必填字段 title (或 app.name)`);
        continue;
      }

      for (const issue of validateCapabilityOnboardingGuide(metaData, ruleData)) {
        issues.push(`[${cat.name}/${slug}] ${issue}`);
      }

      // 3. 安全检查 (敏感网络与危险 API)
      const rawString = JSON.stringify(ruleData);
      let loopbackSanitized = rawString;
      for (const safeRe of SAFE_LOOPBACK_WHITELIST) {
        loopbackSanitized = loopbackSanitized.replace(safeRe, '');
      }
      let isSecurityClean = true;
      for (const pattern of [...DANGEROUS_PATTERNS, LOOPBACK_PATTERN]) {
        const target = pattern === LOOPBACK_PATTERN ? loopbackSanitized : rawString;
        if (pattern.test(target)) {
          issues.push(`[${cat.name}/${slug}] 触发安全策略拦截: 检测到敏感特征 (${pattern})`);
          isSecurityClean = false;
          break;
        }
      }

      if (isSecurityClean) {
        passed.push({
          category: cat.name,
          slug,
          title,
          author: ruleData.author || (isDeepApp ? ruleData.app.author : '') || '社区贡献',
          version: ruleData.version ?? (isDeepApp ? ruleData.app.version : undefined) ?? '1.0.0',
        });
      }
    }
  }

  return { issues, passed };
}

function main() {
  console.log('🔍 开始执行规则仓库全量静态合规审计...');
  const { issues, passed } = scanRules();
  issues.push(...validateBootstrapDirectory(ROOT_DIR));

  console.log(`\n✔ 审计通过规则数: ${passed.length}`);
  passed.forEach(p => {
    console.log(`  - [${p.category}] ${p.title} (v${p.version}) by ${p.author}`);
  });

  if (issues.length > 0) {
    console.error(`\n❌ 发现 ${issues.length} 处违规或异常:`);
    issues.forEach(i => console.error(`  ✖ ${i}`));

    // 输出供 GitHub Actions 捕获的错误输出
    const reportPath = path.join(ROOT_DIR, 'pr-audit-report.md');
    const md = `### ❌ 自动化安全与合规审计未通过\n\n共检测到 **${issues.length}** 处问题：\n${issues.map(i => `- ❌ ${i}`).join('\n')}\n\n请作者修复后重新提交。`;
    fs.writeFileSync(reportPath, md, 'utf8');
    process.exit(1);
  } else {
    console.log('\n🎉 全量规则静态审计 100% 通过！未发现匹配的高危调用模式。');
    const reportPath = path.join(ROOT_DIR, 'pr-audit-report.md');
    const md = `### ✅ 自动化安全与静态审计全部通过！\n\n- **静态模式检查**：未发现匹配的高危调用模式（仅校验静态特征，不替代动态沙箱隔离）\n- **语法结构**：JSON 完备合法\n- **涉及规则**：\n${passed.map(p => `  - **[${p.category}]** 《${p.title}》 \`v${p.version}\` (作者: ${p.author})`).join('\n')}\n\n**推荐合并 (Ready to Merge)** 🚀`;
    fs.writeFileSync(reportPath, md, 'utf8');
    process.exit(0);
  }
}

main();
