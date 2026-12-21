import { spawn } from 'node:child_process';

const children = [];

function start(name, cmd, args) {
  const proc = spawn(cmd, args, {
    stdio: 'inherit',
    env: process.env,
  });
  proc.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
    shutdown();
  });
  children.push(proc);
}

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(0), 250);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start('api', process.execPath, ['server/index.js']);
start('vite', 'npx', ['vite']);
