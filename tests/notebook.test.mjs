import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { localApi, openDatabase } from '../server/local.mjs';

let db, server, origin;
before(async () => {
  db = await openDatabase();
  const handler = localApi(() => db);
  server = createServer((req, res) =>
    handler(req, res, () => {
      res.writeHead(404).end();
    }),
  );
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origin = 'http://127.0.0.1:' + server.address().port + '/_koottu/';
});
after(async () => {
  await new Promise((ok) => server.close(ok));
  await db.close();
});
async function student() {
  const res = await fetch(origin + 'session', { method: 'POST' });
  const cookie = res.headers.get('set-cookie').split(';')[0],
    { id } = await res.json();
  return {
    id,
    cookie,
    rpc: async (name, params = {}) => {
      const r = await fetch(origin + 'rpc/' + name, {
        method: 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const value = await r.json();
      if (!r.ok) throw new Error(value.error);
      return value;
    },
    put: (path, type = 'image/jpeg') =>
      fetch(origin + 'file/' + path, {
        method: 'PUT',
        headers: { cookie, 'Content-Type': type },
        body: new Uint8Array([1, 2, 3]),
      }),
    read: (path) => fetch(origin + 'file/' + path, { headers: { cookie } }),
  };
}
async function stage(user, book, n) {
  const prefix = book + '/' + user.id + '/' + randomUUID();
  const path = prefix + (n ? '.jpg' : '.pdf'),
    thumbnail = n ? prefix + '-thumb.jpg' : null;
  assert.equal((await user.put(path, n ? 'image/jpeg' : 'application/pdf')).status, 200);
  if (thumbnail) assert.equal((await user.put(thumbnail)).status, 200);
  return { path, thumbnail, page_number: n, filename: n ? 'Page ' + n : 'Notes.pdf' };
}
test('invite scopes membership, file reads and file writes to the notebook', async () => {
  const a = await student(),
    b = await student();
  const book = await a.rpc('kn_create', { title: 'Physics', display_name: 'A', starter: true });
  const before = await a.rpc('kn_state', { book });
  assert.deepEqual(before.nodes, []);
  assert.deepEqual(before.assets, []);
  assert.deepEqual(before.requests, []);
  assert.equal(before.members.length, 1);
  assert.deepEqual(await b.rpc('kn_list'), []);
  await assert.rejects(b.rpc('kn_state', { book }), /Join this notebook/);
  const file = await stage(a, book, 8);
  assert.equal((await b.read(file.path)).status, 404);
  assert.notEqual((await b.put(book + '/' + b.id + '/' + randomUUID() + '.jpg')).status, 200);
  await assert.rejects(b.rpc('kn_join', { token: randomUUID(), display_name: 'B' }), /invalid/);
  assert.equal(await b.rpc('kn_join', { token: before.invite_token, display_name: 'B' }), book);
  assert.equal((await b.read(file.path)).status, 200);
  assert.notEqual((await b.put(book + '/' + a.id + '/' + randomUUID() + '.jpg')).status, 200);
  const data = await b.rpc('kn_state', { book });
  assert.equal(data.members.length, 2);
  assert.deepEqual(await b.rpc('kn_list'), [{ id: book, title: 'Physics' }]);
  const again = await fetch(origin + 'session', { method: 'POST', headers: { cookie: b.cookie } });
  assert.equal((await again.json()).id, b.id);
});
test('failed batches preserve requests; retry is atomic and idempotent', async () => {
  const a = await student(),
    b = await student(),
    c = await student();
  const book = await a.rpc('kn_create', { title: 'Science', display_name: 'Student A', starter: false });
  const s = await a.rpc('kn_add_node', { book, parent: null, node_kind: 'subject', title: 'Physics' });
  const ch = await a.rpc('kn_add_node', { book, parent: s, node_kind: 'chapter', title: 'Ray optics' });
  const t = await a.rpc('kn_add_node', { book, parent: ch, node_kind: 'topic', title: 'Lenses' });
  const state = () => a.rpc('kn_state', { book });
  await b.rpc('kn_join', { token: (await state()).invite_token, display_name: 'Student B' });
  await assert.rejects(c.rpc('kn_request', { topic: t, page: 2, message: '' }), /Join this notebook/);
  const stagedA = [await stage(a, book, 3), await stage(a, book, 1)];
  await a.rpc('kn_commit', { topic: t, batch: randomUUID(), files: stagedA });
  const request = { topic: t, page: 2, message: 'Missing derivation' };
  await Promise.all([a.rpc('kn_request', request), b.rpc('kn_request', request)]);
  assert.equal((await state()).requests.length, 1);
  await assert.rejects(a.rpc('kn_request', { ...request, page: 1 }), /already available/);
  const page2 = await stage(b, book, 2),
    batch = randomUUID();
  await assert.rejects(
    b.rpc('kn_commit', {
      topic: t,
      batch,
      files: [page2, { ...page2, page_number: 4, path: book + '/' + b.id + '/' + randomUUID() + '.jpg' }],
    }),
    /incomplete/,
  );
  assert.deepEqual(
    (await state()).assets.map((a) => a.page_number),
    [1, 3],
  );
  assert.equal((await state()).requests.length, 1);
  await b.rpc('kn_commit', { topic: t, batch, files: [page2] });
  await b.rpc('kn_commit', { topic: t, batch, files: [page2] });
  assert.deepEqual(
    (await state()).assets.map((a) => a.page_number),
    [1, 2, 3],
  );
  assert.equal((await state()).requests.length, 0);
  await assert.rejects(
    b.rpc('kn_commit', { topic: t, batch: randomUUID(), files: [page2] }),
    /already in this topic/,
  );
});
test('a PDF fills a whole-topic request and leaves numbered page requests open', async () => {
  const a = await student();
  const book = await a.rpc('kn_create', { title: 'Class', display_name: 'A', starter: true });
  const subject = await a.rpc('kn_add_node', {
    book,
    parent: null,
    node_kind: 'subject',
    title: 'Chemistry',
  });
  const chapter = await a.rpc('kn_add_node', {
    book,
    parent: subject,
    node_kind: 'chapter',
    title: 'Electrochemistry',
  });
  const t = await a.rpc('kn_add_node', {
    book,
    parent: chapter,
    node_kind: 'topic',
    title: 'Galvanic cells',
  });
  await a.rpc('kn_request', { topic: t, page: null, message: '' });
  await a.rpc('kn_request', { topic: t, page: 5, message: '' });
  await a.rpc('kn_commit', { topic: t, batch: randomUUID(), files: [await stage(a, book, null)] });
  const state = await a.rpc('kn_state', { book });
  assert.deepEqual(
    state.requests.filter((r) => r.topic_id === t).map((r) => r.page_number),
    [5],
  );
  assert.equal(state.assets.filter((a) => a.topic_id === t && a.filename === 'Notes.pdf').length, 1);
});

test('group owners can manage members and revoke invitations', async () => {
  const owner = await student(),
    member = await student(),
    invited = await student(),
    rejected = await student();
  await db.query('update auth.users set email=$1 where id=$2', ['private@example.test', owner.id]);
  const group = await owner.rpc('kn_create', { title: 'Private study group', display_name: 'Group owner' });
  const initial = await owner.rpc('kn_state', { book: group });
  assert.equal(initial.owner_id, owner.id);
  assert.equal(initial.members[0].avatar_path, null);
  assert.equal(JSON.stringify(initial).includes('private@example.test'), false);
  const privateProfile = await db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [member.id]);
    return tx.query('select id from public.profiles where id=$1', [owner.id]);
  });
  assert.deepEqual(privateProfile.rows, []);
  await member.rpc('kn_join', { token: initial.invite_token, display_name: 'Group member' });
  const memberFile = group + '/' + owner.id + '/' + randomUUID() + '.jpg';
  assert.equal((await owner.put(memberFile)).status, 200);
  assert.equal((await member.read(memberFile)).status, 200);

  await assert.rejects(
    member.rpc('kn_group_update', { book: group, title: 'Not allowed' }),
    /Only the group owner/,
  );
  await assert.rejects(
    member.rpc('kn_remove_member', { book: group, member: owner.id }),
    /Only the group owner/,
  );
  await assert.rejects(member.rpc('kn_invite_create', { book: group }), /Only the group owner/);

  const avatarPath = owner.id + '/' + randomUUID() + '.webp';
  await db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [owner.id]);
    await tx.query('insert into storage.objects values($1,$2,$3)', [
      'notera-avatars',
      avatarPath,
      JSON.stringify({ mimetype: 'image/webp' }),
    ]);
  });
  await owner.rpc('kn_profile_update', {
    display_name: 'Updated owner',
    school_name: 'North High',
    avatar_path: avatarPath,
  });
  const sharedAvatar = await db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [member.id]);
    return tx.query('select name from storage.objects where bucket_id=$1 and name=$2', [
      'notera-avatars',
      avatarPath,
    ]);
  });
  assert.equal(sharedAvatar.rows.length, 1);
  const privateAvatar = await db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [rejected.id]);
    return tx.query('select name from storage.objects where bucket_id=$1 and name=$2', [
      'notera-avatars',
      avatarPath,
    ]);
  });
  assert.deepEqual(privateAvatar.rows, []);
  assert.equal((await owner.rpc('kn_state', { book: group })).members[0].avatar_path, avatarPath);

  const invite = await owner.rpc('kn_invite_create', { book: group });
  await owner.rpc('kn_invite_revoke', { book: group, invitation: invite.id });
  await assert.rejects(
    rejected.rpc('kn_join', { token: invite.token, display_name: 'Rejected member' }),
    /invalid, expired or revoked/,
  );

  assert.equal((await owner.rpc('kn_state', { book: group })).members[0].name, 'Updated owner');
  await owner.rpc('kn_remove_member', { book: group, member: member.id });
  await assert.rejects(member.rpc('kn_state', { book: group }), /Join this notebook/);
  assert.equal((await member.read(memberFile)).status, 404);
});

test('account deletion transfers owned groups to an existing member', async () => {
  const owner = await student(),
    member = await student();
  const group = await owner.rpc('kn_create', { title: 'Study group', display_name: 'Owner' });
  const state = await owner.rpc('kn_state', { book: group });
  await member.rpc('kn_join', { token: state.invite_token, display_name: 'Member' });
  await owner.rpc('kn_account_delete');
  const remaining = await member.rpc('kn_state', { book: group });
  assert.equal(remaining.owner_id, member.id);
  assert.deepEqual(await member.rpc('kn_list'), [{ id: group, title: 'Study group' }]);
});

test('anonymous sessions cannot call authenticated group RPCs', async () => {
  const owner = await student();
  const group = await owner.rpc('kn_create', { title: 'Private group', display_name: 'Owner' });
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [owner.id]);
      await tx.query("select set_config('request.jwt.claim.is_anonymous','true',true)");
      return tx.query('select public.kn_state($1)', [group]);
    }),
    /verified account/,
  );
});
