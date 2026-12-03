const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore(), [o, rp] = process.env.GITHUB_REPOSITORY.split('/'), link = `https://${o}.github.io/${rp}/`;
const comm = async c => (await db.doc('communities/' + c).get()).data() || {};
async function send(uids, title, body) {
  const tokens = [];
  for (const u of uids) { const s = await db.doc('tokens/' + u).get(); if (s.exists) tokens.push(...(s.data().list || [])); }
  if (!tokens.length) return;
  const res = await admin.messaging().sendEachForMulticast({ tokens, notification: { title, body }, webpush: { fcmOptions: { link } } });
  const dead = [];
  res.responses.forEach((x, i) => { if (!x.success && /not-registered|invalid/.test(x.error.code)) dead.push(tokens[i]); });
  if (dead.length) for (const u of uids) await db.doc('tokens/' + u).set({ list: admin.firestore.FieldValue.arrayRemove(...dead) }, { merge: true });
}
(async () => {
  const ns = await db.collection('notes').where('pushed', '==', false).get();
  for (const d of ns.docs) {
    const n = d.data(), c = await comm(n.c);
    await send((n.to === 'all' ? c.mem || [] : [n.to]).filter(u => u !== n.by), c.name || 'Sharely', n.text);
    await d.ref.update({ pushed: true });
  }
  const today = new Date().toISOString().slice(0, 10), lim = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const ts = await db.collection('todos').where('remind', '==', false).get();
  for (const d of ts.docs) {
    const t = d.data();
    if (!t.d || t.x || t.d > lim) continue;
    if (t.d >= today) { const c = await comm(t.c); await send(c.mem || [], 'Erinnerung: ' + (c.name || 'Sharely'), `${t.t} (${t.d.split('-').reverse().join('.')})`); }
    await d.ref.update({ remind: true });
  }
})().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
