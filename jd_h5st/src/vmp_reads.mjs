// vmp_reads.mjs —— 读插桩日志，列出 SDK 实际读取的环境属性
import { createSigner, feedParams } from './signer.mjs';
import { readFileSync } from 'node:fs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const s = createSigner({
  sdk: 'main_instr.js',
  fingerprint: creds.fp,
  token: creds.token,
  appId: creds.appId,
  bundlePath: 'captures/env_bundle.json',
  verbose: true,
});

const win = s.win;
const out = s.signSync(feedParams(1));
console.log('h5st seg8 len =', String(out.h5st).split(';')[7].length);

const log = win.__mcp_vmp_log || [];
console.log('插桩事件总数 =', log.length);
if (log.length) {
  console.log('事件样例:', JSON.stringify(log[0]).slice(0, 300));
}

// 统计被读取的属性名
const byKey = new Map();
for (const e of log) {
  const k = e && (e.key ?? e.prop ?? e.name);
  if (!k) continue;
  byKey.set(k, (byKey.get(k) || 0) + 1);
}
const sorted = [...byKey.entries()].sort((a, b) => b[1] - a[1]);
console.log('\n被读属性 top 60:');
console.log(sorted.slice(0, 60).map(([k, n]) => `${k}(${n})`).join(' '));

// 环境相关关键字
const envish = sorted.filter(([k]) => /^(userAgent|platform|oscpu|webdriver|plugins|languages|mimeTypes|hardwareConcurrency|deviceMemory|vendor|productSub|appVersion|appName|appCodeName|cookieEnabled|onLine|doNotTrack|buildID|pdfViewer|maxTouchPoints)$/i.test(k));
console.log('\n环境类属性:', envish.map(([k, n]) => `${k}(${n})`).join(' '));
