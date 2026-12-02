const { spawnSync } = require('node:child_process');
const path = require('node:path');

if (process.env.MIRAGE_SKIP_POSTINSTALL === '1') process.exit(0);

const root = path.resolve(__dirname, '..');
const env = { ...process.env, MIRAGE_SKIP_POSTINSTALL: '1' };

for (const target of ['server']) {
  console.log(`\n[setup] installing ${target} dependencies...`);
  const res = spawnSync('npm', ['install', '--prefix', target], { cwd: root, env, stdio: 'inherit', shell: true });
  if (res.status !== 0) {
    console.error(`[setup] npm install failed for ${target}`);
    process.exit(res.status || 1);
  }
}
