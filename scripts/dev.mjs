import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const port = process.env.ALINIR_API_PORT || '4311';
const env = { ...process.env, ALINIR_DEMO: process.env.ALINIR_DEMO ?? '1', ALINIR_API_PORT: port, EXPO_PUBLIC_API_PORT: port };
const options = { cwd: root, stdio: 'inherit', env };
const api = spawn(process.execPath, ['--env-file-if-exists=.env.local', 'server/index.mjs'], options);
const expo = spawn(process.execPath, ['node_modules/expo/bin/cli', 'start', ...args], options);
const children = [api, expo];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on('exit', code => stop(code ?? 0));
  child.on('error', error => {
    console.error(error);
    stop(1);
  });
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
