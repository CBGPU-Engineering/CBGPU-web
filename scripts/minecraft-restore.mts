// Lists or restores world backups through the running host.
//   node scripts/minecraft-restore.mts java            (list)
//   node scripts/minecraft-restore.mts java <file>     (restore; that server restarts)
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const home = process.env.CBGPU_MC_DIR || path.join(homedir(), '.cbgpu-minecraft');
const [id, file] = process.argv.slice(2);
if (!id) throw new Error('give a server: java, mod or vanilla');
if (!file) console.log(readdirSync(path.join(home, 'backups', id)).sort().join('\n'));
else {
  const token = readFileSync(path.join(home, 'control.token'), 'utf8').trim();
  const port = process.env.CBGPU_MC_CONTROL_PORT || 25580;
  const response = await fetch(`http://127.0.0.1:${port}/restore/${id}/${file}`, { method: 'POST', headers: { 'x-cbgpu-mc': token } });
  console.log(await response.json());
}
