import { getUndetectable } from './native.mjs';
import { JSDOM } from 'jsdom';
import vm from 'node:vm';

process.stdout.write('A und = ' + (() => { const u = getUndetectable(); return typeof u + '/' + (u == null); })() + '\n');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://www.jd.com/', runScripts: 'outside-only' });
process.stdout.write('B und = ' + (() => { const u = getUndetectable(); return typeof u + '/' + (u == null); })() + '\n');
process.stdout.write('B2 raw = ' + (() => { try { return typeof vm.runInThisContext('%GetUndetectable()'); } catch (e) { return 'ERR ' + e.message; } })() + '\n');
