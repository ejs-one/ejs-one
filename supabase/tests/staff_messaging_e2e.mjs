// End-to-end test of the register portal's Messages page, run as a member of
// staff (test.teacher) exactly as src/pages/Messages.tsx drives it, then checked
// from the parent's side to prove the reply path. Prints PASS/FAIL per step; no
// secrets printed.
//
// Run:
//   $env:ANON_KEY = '<EXPO_PUBLIC_SUPABASE_ANON_KEY>'   (from sunnydale-one/apps/mobile/.env)
//   node supabase/tests/staff_messaging_e2e.mjs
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
  console.log(`[${mark}] ${step} -> ${res.status} ${snippet}`);
  return mark === 'PASS';
};

const teacher = await signIn('test.teacher@sunnydalesecondary.co.za', 'TestPass123!');
const parent = await signIn('test.parent@sunnydalesecondary.co.za', 'TestPass123!');
let allOk = true;

// 1. the sidebar's conversation list query
const mine = await rest(teacher.token, 'GET', `conversation_participants?select=conversation_id&user_id=eq.${teacher.uid}`);
allOk = log('load my conversations', mine, [200]) && allOk;

// 2. the contact picker: adults only, admitted accounts only
const contacts = await rest(
  teacher.token,
  'GET',
  'profiles?select=id,full_name,email,role&id=neq.' + teacher.uid +
    '&role=in.(parent,admin,teacher,clerk)&account_status=eq.approved&order=full_name',
);
const parentInList = Array.isArray(contacts.body) && contacts.body.some((c) => c.role === 'parent');
const prefectsInList = Array.isArray(contacts.body) && contacts.body.some((c) => c.role === 'prefect');
console.log(`[${contacts.ok && parentInList ? 'PASS' : 'FAIL'}] contact list has parents -> ${contacts.status}, ${Array.isArray(contacts.body) ? contacts.body.length : '?'} contacts`);
console.log(`[${!prefectsInList ? 'PASS' : 'FAIL'}] learner (prefect) accounts are not offered as contacts`);
allOk = allOk && contacts.ok && parentInList && !prefectsInList;

// 3. start a thread, exactly as startConversation() does
const convId = crypto.randomUUID();
const conv = await rest(teacher.token, 'POST', 'conversations', { id: convId, created_by: teacher.uid });
allOk = log('create conversation', conv, [201]) && allOk;

const parts = await rest(teacher.token, 'POST', 'conversation_participants', [
  { conversation_id: convId, user_id: teacher.uid },
  { conversation_id: convId, user_id: parent.uid },
]);
allOk = log('array-insert [self, parent] (the page path)', parts, [201]) && allOk;

// 4. the staff member writes first
const first = await rest(teacher.token, 'POST', 'messages', {
  conversation_id: convId, sender_id: teacher.uid, body: 'E2E staff: teacher to parent',
});
allOk = log('teacher sends message', first, [201]) && allOk;

// 5. the parent sees it, and replies
const parentSees = await rest(parent.token, 'GET', `messages?conversation_id=eq.${convId}&select=id,body`);
const sawOne = Array.isArray(parentSees.body) && parentSees.body.length === 1;
console.log(`[${sawOne ? 'PASS' : 'FAIL'}] parent sees the staff message -> ${parentSees.status}`);
allOk = allOk && sawOne;

const reply = await rest(parent.token, 'POST', 'messages', {
  conversation_id: convId, sender_id: parent.uid, body: 'E2E staff: parent replies',
});
allOk = log('parent replies', reply, [201]) && allOk;

// 6. the staff member reads the reply (this is the defect that was reported)
const teacherSees = await rest(teacher.token, 'GET', `messages?conversation_id=eq.${convId}&select=id,body,sender_id`);
const sawTwo = Array.isArray(teacherSees.body) && teacherSees.body.length === 2;
console.log(`[${sawTwo ? 'PASS' : 'FAIL'}] teacher reads both messages -> ${teacherSees.status}`);
allOk = allOk && sawTwo;

// 7. the in-app notification for the parent, read as the parent
const notif = await rest(parent.token, 'GET', 'notifications?type=eq.message&select=id,title,body');
const notifOk = Array.isArray(notif.body) && notif.body.length > 0;
console.log(`[${notifOk ? 'PASS' : 'FAIL'}] in-app notification written -> ${notif.status}`);
allOk = allOk && notifOk;

// 7b. the sidebar's unread count, then the Messages page marking it read — this
// is the path that used to leave a staff member with no way to notice a message.
const unread = await rest(teacher.token, 'GET', `notifications?select=id&user_id=eq.${teacher.uid}&type=eq.message&read_at=is.null`);
const hasUnread = Array.isArray(unread.body) && unread.body.length > 0;
console.log(`[${hasUnread ? 'PASS' : 'FAIL'}] sidebar unread count sees the new message -> ${unread.status}`);
const markRead = await rest(teacher.token, 'PATCH', `notifications?user_id=eq.${teacher.uid}&type=eq.message&read_at=is.null`, {
  read_at: new Date().toISOString(),
});
const marked = Array.isArray(markRead.body) && markRead.body.length > 0;
console.log(`[${marked ? 'PASS' : 'FAIL'}] opening Messages marks them read -> ${markRead.status}`);
const after = await rest(teacher.token, 'GET', `notifications?select=id&user_id=eq.${teacher.uid}&type=eq.message&read_at=is.null`);
const cleared = Array.isArray(after.body) && after.body.length === 0;
console.log(`[${cleared ? 'PASS' : 'FAIL'}] unread count back to zero -> ${after.status}`);
allOk = allOk && hasUnread && marked && cleared;

// 8. the conversation list shows the thread with the parent's name on it
const list = await rest(
  teacher.token,
  'GET',
  `conversation_participants?select=conversation_id&user_id=eq.${teacher.uid}`,
);
const ids = Array.isArray(list.body) ? [...new Set(list.body.map((r) => r.conversation_id))] : [];
const convs = await rest(teacher.token, 'GET', `conversations?select=id,last_message_at&id=in.(${ids.join(',')})`);
const hasThread = Array.isArray(convs.body) && convs.body.some((c) => c.id === convId && c.last_message_at);
console.log(`[${hasThread ? 'PASS' : 'FAIL'}] thread listed with last_message_at set -> ${convs.status}`);
allOk = allOk && hasThread;

// 9. cleanup: creator deletes the thread (children cascade), owners clear notifications
const del = await rest(teacher.token, 'DELETE', `conversations?id=eq.${convId}`);
console.log(`[INFO] cleanup delete conversation -> ${del.status}`);
const nDelP = await rest(parent.token, 'DELETE', 'notifications?type=eq.message');
const nDelT = await rest(teacher.token, 'DELETE', 'notifications?type=eq.message');
console.log(`[INFO] cleanup notifications -> parent ${nDelP.status}, teacher ${nDelT.status}`);

console.log(`SUMMARY: staffMessaging=${allOk}`);
process.exit(allOk ? 0 : 1);
