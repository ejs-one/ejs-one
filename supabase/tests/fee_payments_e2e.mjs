// End-to-end test of record_fee_payment() and the RLS around it.
const BASE = 'https://nkgtkbuvrsmstastevib.supabase.co';
const KEY = process.env.ANON_KEY;

async function signIn(email, password) {
  const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`signin ${email}: ${r.status} ${j.msg || j.error_description || ''}`);
  return { token: j.access_token, uid: j.user.id };
}
async function post(token, path, body) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function get(token, path) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${token}` },
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

const admin = await signIn('test.admin@sunnydalesecondary.co.za', 'TestPass123!');
const clerk = await signIn('test.teacher@sunnydalesecondary.co.za', 'TestPass123!');
const parent = await signIn('lwandilesenzelwe7@gmail.com', 'TestPass123!');

let ok = true;
const check = (name, cond, extra = '') => {
  if (!cond) ok = false;
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${name}${extra ? ' -> ' + extra : ''}`);
};

// 0. the balance before
const before = await get(parent.token, 'rpc/parent_fee_balances');
const balBefore = Array.isArray(before.body) ? before.body[0]?.balance : undefined;
console.log(`balance before: ${balBefore}`);

// 1. a TEACHER must not be able to record a payment (teachers are staff but not clerk/admin)
const asTeacher = await post(clerk.token, 'rpc/record_fee_payment', {
  p_account_no: 'TEST001', p_amount: 100, p_method: 'cash',
});
check('teacher is refused', asTeacher.status === 400 || asTeacher.status === 403,
  `${asTeacher.status} ${(asTeacher.body?.message ?? JSON.stringify(asTeacher.body)).slice(0, 90)}`);

// 2. an ADMIN can
const asAdmin = await post(admin.token, 'rpc/record_fee_payment', {
  p_account_no: 'TEST001', p_amount: 1000, p_method: 'eft', p_reference: 'E2E-TEST-001',
  p_notes: 'E2E payment check',
});
check('admin records a payment', asAdmin.status === 200, `${asAdmin.status}`);
if (asAdmin.status === 200) {
  const r = asAdmin.body;
  console.log(`  returned balance ${r.balance}, total_paid ${r.total_paid}, learner ${r.learner}`);
  check('balance moved by the payment', Number(r.balance) === Number(balBefore) - 1000,
    `${balBefore} -> ${r.balance}`);
}

// 3. an invalid amount is rejected
const bad = await post(admin.token, 'rpc/record_fee_payment', {
  p_account_no: 'TEST001', p_amount: -50, p_method: 'cash',
});
check('negative amount rejected', bad.status === 400, `${bad.status}`);

// 4. an unknown account is rejected
const unknown = await post(admin.token, 'rpc/record_fee_payment', {
  p_account_no: 'NOPE999', p_amount: 100, p_method: 'cash',
});
check('unknown account rejected', unknown.status === 400, `${unknown.status}`);

// 5. the parent sees the balance moved
const after = await get(parent.token, 'rpc/parent_fee_balances');
const balAfter = Array.isArray(after.body) ? after.body[0]?.balance : undefined;
check('parent balance decreased', Number(balAfter) === Number(balBefore) - 1000, `${balAfter}`);

// 6. the parent can see the payment in their history (RLS)
const parentPayments = await get(parent.token, 'fee_payments?select=amount,method,reference&account_no=eq.TEST001');
check('parent reads own payment history', parentPayments.status === 200 && Array.isArray(parentPayments.body) && parentPayments.body.length > 0,
  `${parentPayments.status} n=${Array.isArray(parentPayments.body) ? parentPayments.body.length : '?'}`);

// 7. the teacher (not a parent) reads nothing from fee_payments
const teacherPayments = await get(clerk.token, 'fee_payments?select=id');
check('teacher reads no fee_payments rows', Array.isArray(teacherPayments.body) && teacherPayments.body.length === 0,
  `n=${Array.isArray(teacherPayments.body) ? teacherPayments.body.length : '?'}`);

// 8. anon cannot call record_fee_payment at all
const asAnon = await post('', 'rpc/record_fee_payment', {
  p_account_no: 'TEST001', p_amount: 99999, p_method: 'cash',
});
check('anon cannot record a payment', asAnon.status >= 400, `${asAnon.status} ${(asAnon.body?.message ?? '').slice(0, 70)}`);

console.log(`\nSUMMARY: feePayments=${ok}`);