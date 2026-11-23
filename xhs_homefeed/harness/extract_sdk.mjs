// 从 sec_scripting 响应里取出 data.data 源码，原样落盘（保留原始字节/语义）。
// CLI: node extract_sdk.mjs      也可被 run.mjs import 调用。
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SAMPLES = path.resolve(HERE, '..', 'samples', 'sdk');

const SHA = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

export const JOBS = [
  { src: 'sec_scripting_resp_181.js', out: 'sdk_runtime.js' },
  { src: 'sec_scripting_resp_103.js', out: 'sdk_runtime_103.js' },
];

export function extractAll({ quiet = false } = {}) {
  const manifest = {};
  for (const job of JOBS) {
    const srcPath = path.join(SAMPLES, job.src);
    const raw = readFileSync(srcPath, 'utf8');
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // 响应体不是纯 JSON（可能带前置噪声）：退化为首个 '{' 到末个 '}'
      parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    }
    const code = parsed?.data?.data;
    if (typeof code !== 'string' || code.length === 0) {
      throw new Error(`${job.src}: data.data 不是非空字符串 (顶层 keys=${Object.keys(parsed || {})})`);
    }
    writeFileSync(path.join(HERE, job.out), code, 'utf8');
    manifest[job.out] = {
      source: job.src,
      sourceBytes: Buffer.byteLength(raw, 'utf8'),
      sourceSha256: SHA(raw),
      codeBytes: Buffer.byteLength(code, 'utf8'),
      codeSha256: SHA(code),
      codeChars: code.length,
      wrapper: { msg: parsed?.msg ?? null, code: parsed?.code ?? null, success: parsed?.success ?? null,
        secPoisonId: parsed?.data?.secPoisonId ?? null },
    };
    if (!quiet) {
      console.log(`[extract] ${job.src} -> ${job.out}  ${manifest[job.out].codeBytes}B  sha256=${manifest[job.out].codeSha256.slice(0, 16)}…`);
    }
  }
  writeFileSync(path.join(HERE, 'sdk_manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  if (!quiet) console.log('[extract] wrote sdk_manifest.json');
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  extractAll();
}
