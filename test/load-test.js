import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = 'http://127.0.0.1:3001';

export const options = {
  stages: [
    { duration: '10s', target: 10 }, // ramp up to 10 virtual users
    { duration: '20s', target: 10 }, // hold 10 users
    { duration: '10s', target: 0 },  // ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],   // <1% errors
    http_req_duration: ['p(95)<500'], // 95% of requests under 500ms
  },
};

export default function () {
  const unique = `${__VU}-${__ITER}-${Date.now()}`;
  const jsonHeaders = { 'Content-Type': 'application/json' };

  // 1. Register (cookie is stored automatically in k6's per-VU cookie jar)
  const regRes = http.post(
    `${BASE_URL}/api/auth/register`,
    JSON.stringify({
      name: `User ${__VU}`,
      email: `k6.${unique}@example.com`,
      password: 'password123',
    }),
    { headers: jsonHeaders }
  );
  check(regRes, { 'register 201': (r) => r.status === 201 });
  if (regRes.status !== 201) return;

  // 2. Create group
  const grpRes = http.post(
    `${BASE_URL}/api/groups`,
    JSON.stringify({ name: `Trip ${unique}` }),
    { headers: jsonHeaders }
  );
  check(grpRes, { 'create group 201': (r) => r.status === 201 });
  const group = grpRes.json('group');
  if (!group) return;

  // 3. Add expense
  const expRes = http.post(
    `${BASE_URL}/api/groups/${group.id}/expenses`,
    JSON.stringify({
      description: 'Dinner',
      totalPaise: 10000,
      paidByMemberId: group.member_id,
      idempotencyKey: `k6-${unique}`,
      splits: [{ memberId: group.member_id, sharePaise: 10000 }],
    }),
    { headers: jsonHeaders }
  );
  check(expRes, { 'create expense 201': (r) => r.status === 201 });

  // 4. Read balances & simplified debts
  const balRes = http.get(`${BASE_URL}/api/groups/${group.id}/balances`);
  check(balRes, { 'balances 200': (r) => r.status === 200 });

  const simpRes = http.get(`${BASE_URL}/api/groups/${group.id}/simplified-debts`);
  check(simpRes, { 'simplified 200': (r) => r.status === 200 });

  sleep(1);
}