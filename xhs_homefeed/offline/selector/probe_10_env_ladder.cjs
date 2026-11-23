// probe_10_env_ladder.cjs — 只读：用「槽位覆盖 + 重跑」的阶梯，推测外部程序需要的 env 槽位
const fs = require('node:fs');
const path = require('node:path');
const { loadExternal } = require('./load_external.cjs');

const page = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'signer', 'page_state.json'), 'utf8'));

const STUB = {
  ctor: 'js:(function MNS_STUB_CTOR(){ this.__stub = 1; })',
  fn: 'js:(function mns_stub_fn(){ return undefined; })',
  obj: 'js:({})',
};

function ladder(label, hex, max = 8) {
  const steps = [];
  const overrides = {};
  for (let k = 0; k < max; k++) {
    let res = null, err = null;
    try { res = loadExternal(hex, { observeEnv: true, envOverrides: { ...overrides } }); } catch (e) { err = e; }
    const patchDesc = Object.entries(overrides).map(([s, v]) => `${s}<-${String(v).slice(0, 30)}`);
    if (res) {
      let call = null;
      try { const o = res.mnsv2(); call = { len: String(o).length, head: String(o).slice(0, 18) }; } catch (e) { call = { callError: String(e.message).slice(0, 80) }; }
      steps.push({ step: k, ok: true, overrides: patchDesc, call, slotsRead: res.meta.envObs.slotsRead });
      return { label, ok: true, steps };
    }
    const msg = String((err.diag && err.diag.errorMessage) || err.message);
    const last = err.diag && err.diag.envObs ? err.diag.envObs.events.slice(-1)[0] : null;
    steps.push({ step: k, ok: false, reason: err.reason, msg: msg.slice(0, 110), lastSlotRead: last, overrides: patchDesc });
    const slot = last ? last.slot : null;
    if (slot == null) { steps.push({ step: k, note: '失败无法归到具体 env 槽位 → 停止（属容器/指令层，不是 env 层）' }); return { label, ok: false, steps }; }
    if (/is not a constructor$/.test(msg)) overrides[slot] = STUB.ctor;
    else if (/is not a function$/.test(msg)) overrides[slot] = STUB.fn;
    else if (/Cannot read properties of (null|undefined)/.test(msg)) overrides[slot] = STUB.obj;
    else if (/Cannot use 'in' operator/.test(msg)) overrides[slot] = STUB.obj;
    else { steps.push({ step: k, note: '报错形态无法自动补桩 → 停止' }); return { label, ok: false, steps }; }
  }
  return { label, ok: false, steps, note: '达到步数上限' };
}

console.log(JSON.stringify({
  pageBc: ladder('page.bc(7558)', page.bc, 6),
  pageC: ladder('page.c(2466)', page.c, 6),
}, null, 2));
