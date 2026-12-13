// Temporary diagnostic: runs the browser tests and, if memory runs low,
// prints the biggest processes and stops the tests before the machine dies.
import os from 'node:os';
import { spawn, execSync } from 'node:child_process';

const t0 = Date.now();
const log = (...a) => console.log(`[diag ${((Date.now() - t0) / 1000).toFixed(1)}s free ${Math.round(os.freemem() / 1e6)}MB load ${os.loadavg()[0].toFixed(1)}]`, ...a);
const child = spawn('node', ['--test', '--test-concurrency=1', '--test-reporter=spec', ...process.argv.slice(2)], { stdio: 'inherit', detached: true });
let last = 0;
const timer = setInterval(() => {
  const free = os.freemem();
  if (Date.now() - last > 3000) { last = Date.now(); log('tick'); }
  if (free < 3e9) {
    log('LOW MEMORY');
    try { console.log(execSync('ps -eo pid,ppid,rss,pcpu,etime,args --sort=-rss | head -15 | cut -c1-250').toString()); } catch (e) { console.log(e.message); }
    try { process.kill(-child.pid, 'SIGKILL'); } catch (_) {}
    clearInterval(timer);
    process.exit(3);
  }
}, 250);
child.on('exit', (code) => { clearInterval(timer); log('tests exited', code); process.exit(code ?? 1); });
