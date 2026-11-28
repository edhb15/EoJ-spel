// Runs unit tests and the headless gameplay, driving and mobile tests.
import { spawnSync } from 'node:child_process';
const run = (args) => spawnSync('node', args, { stdio: 'inherit' }).status;
const codes = [
  run(['tests/unit.mjs']),
  run(['tests/gameplay.mjs', 'tests/out/gp']),
  run(['tests/driving.mjs', 'tests/out/drive']),
  run(['tests/mobile.mjs', 'tests/out/mobile']),
];
process.exit(codes.some(c => c) ? 1 : 0);
