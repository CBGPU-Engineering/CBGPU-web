import assert from 'node:assert/strict';
import test from 'node:test';
import { playersAfter, SERVERS, serverProperties } from '../src/lib/mcRules.ts';

test('three fixed servers, each with its own port', () => {
  assert.equal(new Set(SERVERS.map(server => server.port)).size, 3);
});

test('only real accounts can join, and the console is not exposed', () => {
  const properties = serverProperties('s', 25565);
  for (const line of ['online-mode=true', 'enable-rcon=false', 'enable-query=false']) assert.match(properties, new RegExp(`^${line}$`, 'm'));
});

test('player list follows the server log, not chat that imitates it', () => {
  let players = playersAfter([], '[12:00:00] [Server thread/INFO]: Steve joined the game');
  players = playersAfter(players, '[12:00:01] [Server thread/INFO]: <Steve> Alex joined the game');
  assert.deepEqual(players, ['Steve']);
  assert.deepEqual(playersAfter(players, '[12:00:02] [Server thread/INFO]: Steve left the game'), []);
});

test('old world backups are dropped, recent and daily ones stay', async () => {
  const { expiredBackups } = await import('../src/lib/mcRules.ts');
  const files = Array.from({ length: 30 }, (_, day) => [1, 2].map(n => ({ name: `202601${String(day + 1).padStart(2, '0')}T0${n}0000.tar.gz`, size: 1000 }))).flat();
  const gone = expiredBackups(files);
  assert.equal(files.length - gone.length, 18); // newest 8 (4 days), then 10 more days
  assert.ok(!gone.includes('20260130T010000.tar.gz'));
  assert.ok(gone.includes('20260101T020000.tar.gz'));
  assert.deepEqual(expiredBackups([{ name: 'b', size: 11 * 1024 ** 3 }, { name: 'a', size: 1 }]), ['a']);
});
