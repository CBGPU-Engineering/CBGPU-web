import test from 'node:test';
import assert from 'node:assert/strict';
import { activeAt, refusal, type Booking } from '../src/lib/pcRules.ts';

const now = Date.parse('2026-12-24T03:00:00Z'), hour = 3_600_000;
const taken: Booking = { id: '1', owner: 'a', start: now + hour, end: now + 3 * hour, apps: ['unity'], code: '000001' };

test('a free hour can be booked and an overlapping or repeated one cannot', () => {
  assert.equal(refusal([taken], 'b', now + 3 * hour, 1, ['resolve'], now), null);
  assert.match(refusal([taken], 'b', now + 2 * hour, 1, ['resolve'], now)!, /겹쳐/);
  assert.match(refusal([taken], 'a', now + 5 * hour, 1, ['resolve'], now)!, /이미 예약/);
});

test('past times, long stays and unknown programs are refused', () => {
  assert.ok(refusal([], 'b', now - hour, 1, ['unity'], now));
  assert.ok(refusal([], 'b', now, 4, ['unity'], now));
  assert.ok(refusal([], 'b', now + 8 * 24 * hour, 1, ['unity'], now));
  assert.ok(refusal([], 'b', now, 1, ['cmd'], now));
  assert.ok(refusal([], 'b', now, 1, [], now));
});

test('a booking is active from its start until just before its end', () => {
  assert.equal(activeAt([taken], taken.start)?.id, '1');
  assert.equal(activeAt([taken], taken.end), null);
});
