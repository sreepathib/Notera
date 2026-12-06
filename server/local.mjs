import { PGlite } from '@electric-sql/pglite';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const bucket = 'koottu-notes';
const migration = new URL('../supabase/migrations/001_koottu_notes.sql', import.meta.url);
const schema = `
  create schema auth; create schema storage;
  create role anon; create role authenticated;
  create table auth.users (id uuid primary key,email text,raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as
    $$select jsonb_build_object('sub',auth.uid(),'is_anonymous',coalesce(nullif(current_setting('request.jwt.claim.is_anonymous',true),''),'false')::boolean)$$;
  grant usage on schema auth,storage to authenticated;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text references storage.buckets, name text,metadata jsonb, primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant select,insert on storage.objects to authenticated;
  create table local_sessions(token_hash text primary key,user_id uuid not null references auth.users on delete cascade);
  create table local_files(name text primary key,bytes bytea not null);
`;
const calls = {
  kn_list: [],
  kn_create: ['title', 'display_name', 'starter'],
  kn_join: ['token', 'display_name'],
  kn_state: ['book'],
  kn_add_node: ['book', 'parent', 'node_kind', 'title'],
  kn_request: ['topic', 'page', 'message'],
  kn_commit: ['topic', 'batch', 'files'],
  kn_invite_create: ['book'],
  kn_invite_revoke: ['book', 'invitation'],
  kn_remove_member: ['book', 'member'],
  kn_group_update: ['book', 'title'],
  kn_leave: ['book'],
  kn_group_delete: ['book'],
  kn_profile_update: ['display_name', 'school_name', 'avatar_path'],
  kn_account_delete: [],
};
export async function openDatabase(directory) {
  const db = new PGlite(directory);
  await db.waitReady;
  const { rows } = await db.query("select to_regclass('public.local_sessions') as ready");
  if (!rows[0].ready) {
    await db.exec('begin;' + schema + (await readFile(migration, 'utf8')).replace(/^begin;/, ''));
  }
  const legacy = await db.query("select to_regprocedure('koottu.seed(uuid)') is not null as present");
  if (legacy.rows[0].present) {
    await db.exec(
      await readFile(new URL('../supabase/migrations/002_blank_notebooks.sql', import.meta.url), 'utf8'),
    );
  }
  await db.exec('alter table auth.users add column if not exists email text');
  await db.exec("alter table auth.users add column if not exists raw_user_meta_data jsonb not null default '{}'::jsonb");
  await db.exec(
    "create or replace function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('sub',auth.uid(),'is_anonymous',coalesce(nullif(current_setting('request.jwt.claim.is_anonymous',true),''),'false')::boolean)$$",
  );
  const groups = await db.query("select to_regclass('koottu.invitations') as ready");
  if (!groups.rows[0].ready) {
    await db.exec(
      await readFile(new URL('../supabase/migrations/003_accounts_and_groups.sql', import.meta.url), 'utf8'),
    );
  }
  return db;
}
function problem(status, message) {
  return Object.assign(new Error(message), { status });
}
async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw problem(413, 'This file is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function send(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}
async function asUser(tx, user) {
  await tx.exec('set local role authenticated');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
}
export function localApi(database) {
  return async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/_koottu/')) return next();
    try {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        throw problem(403, 'Open the notebook on its own address.');
      const db = await database();
      const route = url.pathname.slice('/_koottu/'.length);
      const token = (req.headers.cookie || '').match(/(?:^|;\s*)koottu_session=([a-f0-9]{64})(?:;|$)/)?.[1];
      const session =
        token &&
        (await db.query('select user_id from local_sessions where token_hash=$1', [digest(token)])).rows[0];
      if (route === 'session' && req.method === 'POST') {
        if (session) return send(res, { id: session.user_id });
        const id = randomUUID(),
          secret = randomBytes(32).toString('hex');
        await db.transaction(async (tx) => {
          await tx.query('insert into auth.users(id) values ($1)', [id]);
          await tx.query('insert into local_sessions values ($1,$2)', [digest(secret), id]);
        });
        res.setHeader(
          'Set-Cookie',
          'koottu_session=' +
            secret +
            '; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000' +
            (req.socket.encrypted ? '; Secure' : ''),
        );
        return send(res, { id });
      }
      if (!session) throw problem(401, 'Reopen your notebook to start a session.');
      if (route.startsWith('rpc/') && req.method === 'POST') {
        const name = route.slice(4);
        if (!Object.hasOwn(calls, name)) throw problem(404, 'Unknown notebook action.');
        const params = JSON.parse((await readBody(req, 100000)).toString() || '{}');
        const args = calls[name].map((key) =>
          key === 'files' ? JSON.stringify(params[key]) : (params[key] ?? null),
        );
        const result = await db.transaction(async (tx) => {
          await asUser(tx, session.user_id);
          return tx.query(
            'select public.' + name + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ') as value',
            args,
          );
        });
        return send(res, result.rows[0].value);
      }
      if (route.startsWith('file/')) {
        const name = route.slice(5);
        if (req.method === 'PUT') {
          const mime = req.headers['content-type'];
          if (!['image/jpeg', 'application/pdf'].includes(mime)) throw problem(415, 'Choose a photo or PDF.');
          const bytes = await readBody(req, 26214400);
          if (!bytes.length) throw problem(400, 'This file is empty.');
          await db.transaction(async (tx) => {
            await asUser(tx, session.user_id);
            await tx.query('insert into storage.objects values($1,$2,$3)', [
              bucket,
              name,
              JSON.stringify({ mimetype: mime }),
            ]);
            await tx.exec('reset role');
            await tx.query('insert into local_files values($1,$2)', [name, bytes]);
          });
          return send(res, { saved: true });
        }
        if (req.method === 'GET') {
          const file = await db.transaction(async (tx) => {
            await asUser(tx, session.user_id);
            const { rows } = await tx.query(
              'select metadata from storage.objects where bucket_id=$1 and name=$2',
              [bucket, name],
            );
            if (!rows.length) throw problem(404, 'File unavailable.');
            await tx.exec('reset role');
            const result = await tx.query('select bytes from local_files where name=$1', [name]);
            return { bytes: result.rows[0].bytes, type: rows[0].metadata.mimetype };
          });
          res.writeHead(200, {
            'Content-Type': file.type,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          return res.end(Buffer.from(file.bytes));
        }
      }
      throw problem(404, 'Unknown notebook action.');
    } catch (error) {
      if (error.code === '23505') return send(res, { error: 'This file already exists.' }, 409);
      send(res, { error: error.message || 'The notebook could not be loaded.' }, error.status || 400);
    }
  };
}
export function localPlugin() {
  let pending;
  const directory =
    process.env.KOOTTU_DATA_DIR === 'memory://'
      ? undefined
      : resolve(process.env.KOOTTU_DATA_DIR || '.koottu-data');
  const handler = localApi(() => (pending ??= openDatabase(directory)));
  return {
    name: 'koottu-local-server',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
