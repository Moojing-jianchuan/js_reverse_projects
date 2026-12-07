// verify_offline.mjs — 离线值 vs 浏览器 golden 逐段比对
import { createSigner } from './signer.mjs';

const GOLDEN = [
  {
    page: 2,
    t: 1796397751404,
    body: '{"page":2,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}',
    h5st: '20261204232234408;<REDACTED_FP>;b5216;tk03<REDACTED_TOKEN>;ec823bd49974c87d25f829eb4d4e83a6f056cdf0678788990c3a49044c4ddff0;5.3;1796397751408;of7ruCLj1HVN5DUNCmYeJSEQCyFNGipjxjpPFipjLDrg3roe6X4e0H4f1H4e6rJdJbEjLrJp-jJWfWnNfSGXB2VPJrJdJbYf2iFjLrJp-j4fLDIj9e1TJrpjh7JjKKIe5PYSFSYeImISFSVS1TVS1TISJeVdFaVSKSFfyXFjLDIj7SnQEiVS0ipjLDrgJXodKm4eJGoe4X4TJeYTynYSHW1eFm1fFe1e7n4TFileJrJdJfUT1yVTIipjLDrgJnYgJrJdJbYOJipjLDrgJTIg4zZe1uWS-GFSMWoRJrJdJTEjLrJp-jJfWKkX7CWg0eYVzqGjLDIj_ulS9mFPJrpjh7Jj5fIQCOGjLDIjFqEjLrJp-3kjLDbfLDIj2nYOJipjLrpjh7Jj3TngjmHjLDIj4nYOJipjLrpjh75fLDIj6nYOJipjLrpjh75e6rJdJrYf2iFjLrpjLDrgz3pjxjJf6XETJrpjLrJp-j5Pfa2X3eISauFjLDIj_ulS9mFPJrpjLrJp-rojxjpd2iFjLrpjLDrg7rJdJPYOJipjLrpjh7Zd5rJdJTYOJipjLrpjh7pfLDIj2XETJrpjLrJp-rojxjpe2iFjLrpjLDrg4bojxj5f2iFjLrpjLDrgJbIg6zpfJrJdJnYOJipjLrpjh7pfLDIjAOEjLrpjLDrg2rJdJfkQJrpjLrJp-rojxjpQJrpjLrJp-rojxjpS0ipjLrpjh-kjxjpS9WlOzWFjLrJp-30NLDIj7qEjLrJp-jpf9jYe6DIO5q5d3ToNL-oe1zVRUq5d7zpf6rpWdq5P0ulS9G1WJrJdJnVO4ipjLD7N;be69567089258f0a6f5b240a49c9196235baca0463e3dafd788b3f65459af3ae;qbkgHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT',
  },
  {
    page: 6,
    t: 1796397891268,
    body: '{"page":6,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}',
    h5st: '20261204232454271;<REDACTED_FP>;b5216;tk03<REDACTED_TOKEN>;84a8a2a008ae52dcfacdfe2141678507aab1343c29621c49dbdf435dfd1bcd1f;5.3;1796397891271;of7ruCLj1HVN5DUNCmYeJSEQCyFNGipjxjpPFipjLDrgzTIf6Hod0H4f1H4e6rJdJbEjLrJp-jJWfWnNfSGXB2VPJrJdJbYf2iFjLrJp-j4fLDIj9e1TJrpjh7JjKKIe5PYSFSYeImISFSVS1TVS1TISJeVdFaVSKSFfyXFjLDIj7SnQEiVS0ipjLDrgJXodKm4eJGoe4X4TJeYTynYSHW1eFm1fFe1e7n4TFileJrJdJfUT1yVTIipjLDrgJnYgJrJdJbYOJipjLDrgJTIg4zZe1uWS-GFSMWoRJrJdJTEjLrJp-j5e0OUT6KUYbeodZiFjLDIj_ulS9mFPJrpjh7Jj5fIQCOGjLDIjFqEjLrJp-3kjLDbfLDIj2nYOJipjLrpjh75fLDIj6nYOJipjLrpjh75e6rJdJrYf2iFjLrpjLDrgz3pjxjJf6XETJrpjLrJp-jZN2eYTbeIQyuHjLDIj_ulS9mFPJrpjLrJp-rojxjpd2iFjLrpjLDrg7rJdJPYOJipjLrpjh7Zd5rJdJTYOJipjLrpjh7pfLDIj2XETJrpjLrJp-rojxjpe2iFjLrpjLDrg4bojxj5f2iFjLrpjLDrgJbIg6zpfJrJdJnYOJipjLrpjh7pfLDIjAOEjLrpjLDrg2rJdJfkQJrpjLrJp-rojxjpQJrpjLrJp-rojxjpS0ipjLrpjh-kjxjpS9WlOzWFjLrJp-30NLDIj7qEjLrJp-jpf9jYe6DIO5q5d3ToNL-oe1zVRUq5d7zpf6rpWdq5P0ulS9G1WJrJdJnVO4ipjLD7N;c72e0d2e902ed6ae47050a0b4d66200260ecd793be22f97c12d3266f8452a4c2;qbkgHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT',
  },
];

const LABELS = ['seg1(时间)', 'seg2(fp)', 'seg3(appid)', 'seg4(token)', 'seg5(sign)', 'seg6(ver)', 'seg7(ts)', 'seg8(env)', 'seg9(hash)', 'seg10(tail)'];

const s = createSigner({ verbose: true });
console.log('info =', JSON.stringify(s.info), '\n');

for (const g of GOLDEN) {
  const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: g.body, t: g.t });
  const a = g.h5st.split(';');
  const b = String(out.h5st).split(';');
  console.log(`===== golden page=${g.page} t=${g.t}  (段数 golden=${a.length} offline=${b.length})`);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? '', y = b[i] ?? '';
    const same = x === y;
    console.log(`  ${same ? '✓' : '✗'} ${LABELS[i] ?? 'seg' + (i + 1)}`);
    if (!same) {
      console.log(`      golden: ${x.slice(0, 130)}${x.length > 130 ? '…(' + x.length + ')' : ''}`);
      console.log(`      offline:${y.slice(0, 130)}${y.length > 130 ? '…(' + y.length + ')' : ''}`);
      let k = 0; while (k < Math.min(x.length, y.length) && x[k] === y[k]) k++;
      console.log(`      首个不同字符位置: ${k}  (${JSON.stringify(x[k])} vs ${JSON.stringify(y[k])})`);
    }
  }
  console.log('');
}
