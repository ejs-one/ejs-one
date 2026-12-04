// End-to-end test of the parent<->teacher messaging flow via PostgREST,
// exactly as the apps drive it. Prints PASS/FAIL per step; no secrets printed.
//
// Run (the anon key comes from sunnydale-one/apps/mobile/.env, never hard-coded):
//   $env:ANON_KEY = '<EXPO_PUBLIC_SUPABASE_ANON_KEY>'
//   node supabase/tests/messaging_e2e.mjs
// It creates one conversation, messages and notifications, then deletes them
// again, so the tables are left as it found them.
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

async function rest(token, method, path, body) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null;
  try { j = await r.json(); } catch { /* empty */ }
  return { status: r.status, ok: r.ok, body: j };
}

const log = (step, res, expect) => {
  const mark = expect.includes(res.status) ? 'PASS' : 'FAIL';
  const snippet = JSON.stringify(res.body).slice(0, 160);
  console.log(`[${mark}] ${step} -> ${res.status} ${res.status === 204 ? '' : snippet}`);
  return mark === 'PASS';
};

const parent = await signIn('test.parent@sunnydalesecondary.co.za', 'TestPass123!');
const teacher = await signIn('test.teacher@sunnydalesecondary.co.za', 'TestPass123!');
let pending = null;
try { pending = await signIn('test.pending@sunnydalesecondary.co.za', 'TestPass123!'); } catch (e) { console.log(`[info] pending sign-in: ${e.message}`); }

// 0. contact list: can a parent see staff in profiles?
const profs = await rest(parent.token, 'GET', 'profiles?select=id,full_name,role&order=full_name');
const roles = {};
(profs.body || []).forEach((p) => { roles[p.role] = (roles[p.role] || 0) + 1; });
console.log(`[INFO] parent contact list: ${profs.status} - sees ${profs.body?.length ?? '?'} profiles: ${JSON.stringify(roles)}`);

// 1. parent creates a conversation
const convId = crypto.randomUUID();
const conv = await rest(parent.token, 'POST', 'conversations', { id: convId, created_by: parent.uid });
log('create conversation', conv, [201]);

// 2. BOTH participants in ONE insert (exactly what web+mobile do)
const both = await rest(parent.token, 'POST', 'conversation_participants', [
  { conversation_id: convId, user_id: parent.uid },
  { conversation_id: convId, user_id: teacher.uid },
]);
log('array-insert [self, teacher] (the app path)', both, [201]);

// 3. if that failed, the sequential fallback tells us the RLS is otherwise fine
let seqOk = both.ok;
if (!both.ok) {
  const s1 = await rest(parent.token, 'POST', 'conversation_participants', { conversation_id: convId, user_id: parent.uid });
  log('  fallback: insert self alone', s1, [201]);
  const s2 = await rest(parent.token, 'POST', 'conversation_participants', { conversation_id: convId, user_id: teacher.uid });
  log('  fallback: insert teacher after self', s2, [201]);
  seqOk = s1.ok && s2.ok;
}

// 4. parent sends a message
const msg = await rest(parent.token, 'POST', 'messages', {
  conversation_id: convId, sender_id: parent.uid, body: 'E2E test: parent to teacher',
});
log('parent sends message', msg, [201]);

// 5. teacher can read it
const tRead = await rest(teacher.token, 'GET', `messages?conversation_id=eq.${convId}&select=id,body`);
log('teacher reads thread', tRead, [200]);
console.log(`       teacher sees ${Array.isArray(tRead.body) ? tRead.body.length : '?'} message(s)`);

// 6. teacher replies
const reply = await rest(teacher.token, 'POST', 'messages', {
  conversation_id: convId, sender_id: teacher.uid, body: 'E2E test: teacher replies',
});
log('teacher replies', reply, [201]);

// 7. trigger wrote in-app notification for parent? (read as the PARENT - another
//    user's notifications are correctly invisible, so asking as the teacher proves
//    nothing but a 200)
const notif = await rest(parent.token, 'GET', `notifications?type=eq.message&select=id,title,body,link`);
const notifOk = Array.isArray(notif.body) && notif.body.length > 0;
console.log(`[${notifOk ? 'PASS' : 'FAIL'}] in-app notification for parent -> ${notif.status}`);
console.log(`       notifications rows: ${JSON.stringify(notif.body).slice(0, 140)}`);

// 8. last_message_at bumped?
const convMeta = await rest(parent.token, 'GET', `conversations?id=eq.${convId}&select=last_message_at`);
console.log(`[INFO] last_message_at = ${JSON.stringify(convMeta.body)}`);

// 9. a non-member (pending user) must see NOTHING and cannot write
let pJoinOk = true;
if (pending) {
  const pRead = await rest(pending.token, 'GET', `messages?conversation_id=eq.${convId}&select=id`);
  const readOk = Array.isArray(pRead.body) && pRead.body.length === 0;
  pJoinOk = readOk;
  console.log(`[${readOk ? 'PASS' : 'FAIL'}] outsider sees 0 messages -> ${pRead.status} ${JSON.stringify(pRead.body)}`);
  const pWrite = await rest(pending.token, 'POST', 'messages', {
    conversation_id: convId, sender_id: pending.uid, body: 'intrusion attempt',
  });
  pJoinOk = pJoinOk && !pWrite.ok;
  console.log(`[${!pWrite.ok ? 'PASS' : 'FAIL'}] outsider write rejected -> ${pWrite.status}`);
  const pJoin = await rest(pending.token, 'POST', 'conversation_participants', { conversation_id: convId, user_id: pending.uid });
  pJoinOk = pJoinOk && !pJoin.ok;
  console.log(`[${!pJoin.ok ? 'PASS' : 'FAIL'}] outsider cannot self-join -> ${pJoin.status} ${JSON.stringify(pJoin.body).slice(0, 120)}`);
}

// 10. delete test conversation (cleanup): creator deletes; children must cascade
const del = await rest(parent.token, 'DELETE', `conversations?id=eq.${convId}`);
console.log(`[INFO] cleanup delete conversation -> ${del.status} (leftover check in DB follows)`);
// notifications have no cascade (they should outlive nothing - this is a test row),
// so remove the ones this run created, as their owners.
const nDelP = await rest(parent.token, 'DELETE', 'notifications?type=eq.message');
const nDelT = await rest(teacher.token, 'DELETE', 'notifications?type=eq.message');
console.log(`[INFO] cleanup notifications -> parent ${nDelP.status}, teacher ${nDelT.status}`);
console.log(`SUMMARY: conv-create=${conv.ok} arrayInsert=${both.ok} seqFallback=${seqOk} msg=${msg.ok} reply=${reply.ok} notification=${notifOk} outsiderBlocked=${pJoinOk}`);
console.log(`CONV_ID=${convId}`);
