// Inactive-user cleanup against a simulated machine, through the Biometric Attendance app itself:  node tools/cleanup-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startSimulator } from './zk-sim.mjs';
import { ZKClient } from '../lib/zk.mjs';

const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-'));
const sim = startSimulator({ port: 14391, users: 12, days: 2 });
const app = spawn(process.execPath, ['--no-warnings', 'server.mjs', '--port=5198', `--data=${data}`], { cwd: root, stdio: 'ignore' });
const base = 'http://127.0.0.1:5198';
const api = async (p, init) => { const r = await fetch(base + p, { ...init, headers: { 'Content-Type': 'application/json' } }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
try {
  for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/state'); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  const state = (await api('/api/state')).json;
  for (const d of state.devices) await api(`/api/devices/${d.id}`, { method: 'DELETE' });
  await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: 'SIM', ip: '127.0.0.1', port: 14391, protocol: 'tcp' }) });
  await new Promise((r) => setTimeout(r, 100));
  const zk = new ZKClient({ host: '127.0.0.1', port: 14391, timeout: 3000 });
  await zk.connect(); const before = await zk.getUsers(); await zk.disconnect();
  const admin = before.find((u) => u.privilege === 14), normal = before.filter((u) => u.privilege !== 14);
  const ids = [normal[1].userId, normal[2].userId.padStart(8, '0'), '99999', ...(admin ? [admin.userId] : [])];
  const r = await api('/api/remove-users', { method: 'POST', body: JSON.stringify({ ids }) });
  assert.equal(r.status, 200); const m = r.json.results[0];
  assert.equal(m.machine, 'SIM'); assert.equal(m.error, undefined);
  assert.deepEqual(m.removed.map((u) => u.userId).sort(), [normal[1].userId, normal[2].userId].sort());
  assert.ok(m.notFound.includes('99999'));
  if (admin) assert.deepEqual(m.kept.map((u) => u.userId), [admin.userId]);
  await zk.connect(); const after = await zk.getUsers(); await zk.disconnect();
  assert.equal(after.length, before.length - 2);
  assert.ok(!admin || after.some((u) => u.userId === admin.userId), 'the administrator stays');
  assert.equal((await api('/api/remove-users', { method: 'POST', body: JSON.stringify({ ids: [] }) })).status, 400);
  assert.equal((await api('/api/remove-users', { method: 'POST', body: JSON.stringify({ ids: ['bad id;'] }) })).status, 400);
  console.log('PASS  cleanup removes the listed users, keeps an administrator, reports the unknown ID');
} finally { app.kill(); await sim.close(); }