// Does the runtime generation (mns0301) come from the ds payload's __bc? Try payload-first, then mns module.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { installEnv } = require('./sdk_env.cjs');

installEnv();
const g = globalThis;
const d = path.join(__dirname, '..', 'samples', 'sdk');

// 1) the ds/scripting payload (same bytes the live page executes)
const ds = JSON.parse(fs.readFileSync(path.join(d, 'sec_scripting_resp_103.js'), 'utf8')).data.data;
try { vm.runInThisContext(ds, { filename: 'ds_payload.js' }); } catch (e) { console.log('ds eval ERR', String(e.message).slice(0, 120)); }
console.log('after ds: _dsf=%s __bc=%s(%d) __$c=%s', typeof g._dsf, typeof g.__bc, String(g.__bc || '').length, String(g.__$c || '').slice(0, 12));
if (typeof g._dsf === 'function') {
  try { console.log('  _dsf() ->', String(g._dsf()).slice(0, 60)); } catch (e) { console.log('  _dsf ERR', String(e.message).slice(0, 80)); }
}

// 2) the mns module
try { vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8'), { filename: 'mns_code.js' }); }
catch (e) { console.log('mns eval ERR', String(e.message).slice(0, 120)); }
console.log('mnsv2:', typeof g.mnsv2);

if (typeof g.mnsv2 === 'function') {
  const sign = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
  const out = g.mnsv2(sign, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c');
  console.log('x3:', String(out).slice(0, 40), 'len', String(out).length);
}
