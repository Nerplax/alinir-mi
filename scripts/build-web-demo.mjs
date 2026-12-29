import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['node_modules/expo/bin/cli', 'export', '--platform', 'web'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    EXPO_PUBLIC_DEMO_MODE: '1',
  },
});

if ((result.status ?? 1) !== 0) {
  process.exit(result.status ?? 1);
}

if (existsSync('public/demo-products')) {
  mkdirSync('dist/demo-products', { recursive: true });
  cpSync('public/demo-products', 'dist/demo-products', { recursive: true });
}
