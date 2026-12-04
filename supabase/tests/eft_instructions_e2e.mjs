// End-to-end test of the EFT instructions flow.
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
async function rpc(token, fn, args = {}) {
  const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function rest(token, method, path, body) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers: { apikey: KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

const admin = await signIn('test.admin@sunnydalesecondary.co.za', 'TestPass123!');
const teacher = await signIn('test.teacher@sunnydalesecondary.co.za', 'TestPass123!');
const senzelwe = await signIn('lwandilesenzelwe7@gmail.com', 'TestPass123!');
const otherParent = await signIn('test.parent@sunnydalesecondary.co.za', 'TestPass123!');

let ok = true;
const check = (name, cond, extra = '') => { if (!cond) ok = false; console.log(`[${cond ? 'PASS' : 'FAIL'}] ${name}${extra ? ' -> ' + extra : ''}`); };

// 1. unpublished: parents see nothing
const before = await rpc(senzelwe.token, 'parent_fee_instructions');
check('unpublished details hidden from parents', before.body?.published !== true,
  `published=${before.body?.published}`);

// 2. a teacher cannot write the bank details
const teacherWrite = await rest(teacher.token, 'POST', 'school_payment_details', {
  id: true, bank_name: 'Fake Bank', account_name: 'x', account_number: '1',
});
check('teacher cannot write payment details', teacherWrite.status >= 400, `${teacherWrite.status}`);

// 3. an admin publishes
const publish = await rest(admin.token, 'POST', 'school_payment_details', {
  id: true,
  bank_name: 'Sunnydale Test Bank',
  account_name: 'Sunnydale Secondary School',
  account_number: '012 345 6789',
  branch_code: '051001',
  account_type: 'cheque',
  instructions: 'Use your child fee account number as the reference. Allow 2 working days.',
  published: true,
});
check('admin publishes details', publish.status === 201 || publish.status === 200, `${publish.status}`);

// 4. the parent now sees the details AND their own child's reference
const after = await rpc(senzelwe.token, 'parent_fee_instructions');
check('parent sees bank details', after.body?.published === true && after.body?.bank_name === 'Sunnydale Test Bank');
check('parent sees own child reference',
  Array.isArray(after.body?.references) && after.body.references.some(r => r.account_no === 'TEST001'),
  JSON.stringify(after.body?.references ?? []));

// 5. a different parent sees the bank details but NOT this family's reference
const other = await rpc(otherParent.token, 'parent_fee_instructions');
check('other parent sees bank details', other.body?.published === true);
const leaked = (other.body?.references ?? []).some(r => r.account_no === 'TEST001');
check('other parent does NOT see TEST001 reference', !leaked,
  `refs=${JSON.stringify((other.body?.references ?? []).map(r => r.account_no))}`);

// 6. anon is refused
const anon = await rpc('', 'parent_fee_instructions');
check('anon cannot read payment details', anon.status >= 400, `${anon.status}`);

// 7. single row only: a second insert with a different id must fail
const second = await rest(admin.token, 'POST', 'school_payment_details', {
  id: false, bank_name: 'Second', account_name: 'y', account_number: '2',
});
check('only one settings row allowed', second.status >= 400, `${second.status}`);

console.log(`\nSUMMARY: eftDetails=${ok}`);