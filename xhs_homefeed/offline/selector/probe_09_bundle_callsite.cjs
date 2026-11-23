// probe_09_bundle_callsite.cjs — 只读：从 bundle 里抽出 mns 安装器的**真实调用点与 env 数组**
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const files = ['vendor-dynamic.js', 'module_4455.js'].map((f) => path.join(ROOT, 'samples', 'sdk', f));

for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const hits = [];
  let i = -1;
  while ((i = s.indexOf('_AUuXfEG27Xa3x', i + 1)) !== -1) {
    hits.push({ at: i, ctx: s.slice(Math.max(0, i - 260), i + 520) });
  }
  console.log('#####', path.basename(f), 'hits=', hits.length);
  hits.forEach((h, k) => console.log(`--- #${k} @${h.at} ---\n${h.ctx}\n`));
}
