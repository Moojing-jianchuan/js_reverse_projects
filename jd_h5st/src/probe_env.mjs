// probe_env.mjs —— 直连 createEnv，看补环境诊断
import { createEnv } from './env.mjs';

const { win, diag } = createEnv({ ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0', profile: { headChild: 32, bodyChild: 22 } });
process.stdout.write('diag = ' + JSON.stringify(diag) + '\n');
const doc = win.document;
process.stdout.write('all in document = ' + ('all' in doc) + '\n');
process.stdout.write('typeof all = ' + typeof doc.all + '\n');
process.stdout.write('all === undefined = ' + (doc.all === undefined) + ' ; all === null = ' + (doc.all === null) + ' ; all == null = ' + (doc.all == null) + '\n');
process.stdout.write('doc proto name = ' + (Object.getPrototypeOf(doc) && Object.getPrototypeOf(doc).constructor && Object.getPrototypeOf(doc).constructor.name) + '\n');
process.stdout.write('has own all on proto chain: ' + (() => { let p = doc, n = 0; while (p && n < 6) { if (Object.getOwnPropertyDescriptor(p, 'all')) return n; p = Object.getPrototypeOf(p); n++; } return -1; })() + '\n');
process.stdout.write('Window.toString (in realm) = ' + win.Function.prototype.toString.call(win.Window) + '\n');
const d = Object.getOwnPropertyDescriptor(win, 'window');
process.stdout.write('getter source (in realm) = ' + win.Function.prototype.toString.call(d.get) + '\n');
process.stdout.write('Function.prototype.toString.toString (in realm) = ' + win.Function.prototype.toString.call(win.Function.prototype.toString) + '\n');
