import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['node_modules/expo/bin/cli', 'export', '--platform', 'web'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    EXPO_PUBLIC_DEMO_MODE: '1',
  },
});

process.exit(result.status ?? 1);
