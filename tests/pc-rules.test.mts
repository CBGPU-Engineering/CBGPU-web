import test from 'node:test';
import assert from 'node:assert/strict';
import { activeAt, decide, refusal, type Booking } from '../src/lib/pcRules.ts';

const now = Date.parse('2026-12-24T03:00:00Z'), hour = 3_600_000;
const taken: Booking = { id: '1', owner: 'a', start: now + hour, end: now + 3 * hour, apps: ['isaac'], code: '000001' };

test('a free hour can be booked and an overlapping or repeated one cannot', () => {
  assert.equal(refusal([taken], 'b', now + 3 * hour, 1, ['isaac'], now), null);
  assert.match(refusal([taken], 'b', now + 2 * hour, 1, ['isaac'], now)!, /겹쳐/);
  assert.match(refusal([taken], 'a', now + 5 * hour, 1, ['isaac'], now)!, /이미 예약/);
});

test('past times, long stays and unknown programs are refused', () => {
  assert.ok(refusal([], 'b', now - hour, 1, ['isaac'], now));
  assert.ok(refusal([], 'b', now, 1.5, ['isaac'], now));
  assert.equal(refusal([], 'b', now, 60 * 24, ['isaac'], now), null);
  assert.ok(refusal([], 'b', now + 8 * 24 * hour, 1, ['isaac'], now));
  assert.ok(refusal([], 'b', now, 1, ['cmd'], now));
  assert.ok(refusal([], 'b', now, 1, [], now));
});

test('a booking is active from its start until just before its end', () => {
  assert.equal(activeAt([taken], taken.start)?.id, '1');
  assert.equal(activeAt([taken], taken.end), null);
});

test('a request holds no time and gives no access until an administrator approves it', () => {
  const ask: Booking = { ...taken, id: '2', owner: 'b', start: now, end: now + 72 * hour, state: 'pending' };
  assert.equal(activeAt([ask], now), null);
  assert.equal(refusal([ask], 'c', now, 1, ['isaac'], now), null);
  assert.match(refusal([ask], 'b', now + 100 * hour, 1, ['isaac'], now)!, /이미 예약/);
  assert.match(decide([ask, taken], '2', true, now).why!, /겹쳐/);
  const yes = decide([ask], '2', true, now);
  assert.equal(yes.why, null); assert.equal(activeAt(yes.list, now)?.id, '2');
  assert.match(decide(yes.list, '2', false, now).why!, /이미 처리/);
  const no = decide([ask], '2', false, now);
  assert.equal(activeAt(no.list, now), null);
  assert.equal(refusal(no.list, 'b', now, 1, ['isaac'], now), null);
});
