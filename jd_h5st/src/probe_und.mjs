// probe_und.mjs
import vm from 'node:vm';
process.stdout.write('typeof process.getBuiltinModule = ' + typeof globalThis.process?.getBuiltinModule + '\n');
try {
  const v8 = globalThis.process.getBuiltinModule('node:v8');
  process.stdout.write('v8 module = ' + typeof v8 + '\n');
  v8.setFlagsFromString('--allow-natives-syntax');
  const und = vm.runInThisContext('%GetUndetectable()');
  process.stdout.write('und = ' + typeof und + ' ; ==null ' + (und == null) + '\n');
} catch (e) {
  process.stdout.write('ERROR: ' + e.message + '\n' + (e.stack || '') + '\n');
}
