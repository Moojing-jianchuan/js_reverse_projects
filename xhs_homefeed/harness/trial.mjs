import { runSdk, callSigner } from './sandbox.mjs';
const feats = process.argv[2] ? process.argv[2].split(',') : [];
const rec = runSdk({ features: feats, label: feats.join('+') || 'none' });
console.log('ok=', rec.ok, 'ms=', rec.elapsedMs);
if (rec.error) { console.log('ERR', rec.error.name, rec.error.message); console.log(rec.error.stack); }
console.log('defined', JSON.stringify(rec.defined));
console.log('xhr', JSON.stringify(rec.xhrHooks, null, 1));
console.log('addedGlobals', rec.addedGlobals.slice(0, 40));
console.log('addedFns', JSON.stringify(rec.addedFns.slice(0, 40)));
console.log('counters', JSON.stringify(rec.counters));
const s = callSigner(rec.env.win, '/api/sns/web/v1/homefeed', { num: 43, category: 'homefeed.fashion_v3' });
console.log('signer', JSON.stringify({ ...s, raw: s.raw, decoded: s.decoded && s.decoded.json }, null, 1));
