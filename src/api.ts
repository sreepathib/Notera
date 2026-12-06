import type { Book, BookLink, Kind } from './data';
import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const hosted = Boolean(url || key);
let clientPromise: Promise<SupabaseClient> | undefined;
function client() {
  if (!url || !key) throw new Error('Set both Supabase values in .env.local, then restart the app.');
  return (clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key),
  ));
}
async function local<T>(endpoint: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/_koottu/' + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the notebook. Check your connection and retry.');
  }
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw new Error('Start the included notebook server or configure Supabase to share this notebook.');
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Could not open this notebook.');
  return result as T;
}
let starting: Promise<string> | undefined;
async function start() {
  if (!hosted) return (await local<{ id: string }>('session', {})).id;
  const sb = await client();
  const { data, error } = await sb.auth.getSession();
  if (error) throw error;
  const user = data.session?.user;
  if (!user || user.is_anonymous) throw new Error('Sign in with a verified account to continue.');
  return user.id;
}
export function session() {
  if (hosted) return start();
  return (starting ??= start().catch((error) => {
    starting = undefined;
    throw error;
  }));
}
export async function authClient() {
  if (!hosted) throw new Error('Configure Supabase to use account authentication.');
  return client();
}
export async function currentUser() {
  if (!hosted) return null;
  const { data, error } = await (await client()).auth.getUser();
  if (error) throw new Error(error.message);
  return data.user;
}
async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  await session();
  if (!hosted) return local<T>('rpc/' + name, args);
  const { data, error } = await (await client()).rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export const api = {
  list: () => rpc<BookLink[]>('kn_list'),
  create: (title: string, display_name: string) =>
    rpc<string>('kn_create', { title, display_name, starter: false }),
  join: (token: string, display_name: string) => rpc<string>('kn_join', { token, display_name }),
  state: (book: string) => rpc<Book>('kn_state', { book }),
  add: (book: string, parent: string | null, node_kind: Kind, title: string) =>
    rpc<string>('kn_add_node', { book, parent, node_kind, title }),
  request: (topic: string, page: number | null, message: string) =>
    rpc<void>('kn_request', { topic, page, message }),
  commit: (topic: string, batch: string, files: unknown[]) => rpc<void>('kn_commit', { topic, batch, files }),
  createInvite: (book: string) => rpc<{ id: string; token: string; expires_at: string }>('kn_invite_create', { book }),
  revokeInvite: (book: string, invitation: string) =>
    rpc<void>('kn_invite_revoke', { book, invitation }),
  removeMember: (book: string, member: string) => rpc<void>('kn_remove_member', { book, member }),
  updateGroup: (book: string, title: string) => rpc<void>('kn_group_update', { book, title }),
  leaveGroup: (book: string) => rpc<void>('kn_leave', { book }),
  deleteGroup: (book: string) => rpc<void>('kn_group_delete', { book }),
  profile: async () => {
    const userId = await session();
    if (!hosted) return { display_name: localStorage.getItem('koottu.name') || '', school_name: null, avatar_path: null };
    const { data, error } = await (await client())
      .from('profiles')
      .select('display_name,school_name,avatar_path')
      .eq('id', userId)
      .single();
    if (error) throw new Error(error.message);
    return data as { display_name: string; school_name: string | null; avatar_path: string | null };
  },
  updateProfile: async (display_name: string, school_name: string | null, avatar_path: string | null) => {
    if (!hosted) localStorage.setItem('koottu.name', display_name);
    await rpc<void>('kn_profile_update', { display_name, school_name, avatar_path });
  },
  updateEmail: async (email: string) => {
    if (!hosted) throw new Error('Email settings require a configured Supabase project.');
    const { error } = await (await client()).auth.updateUser({ email });
    if (error) throw new Error(error.message);
  },
  uploadAvatar: async (blob: Blob) => {
    const userId = await session();
    if (!hosted) throw new Error('Profile pictures require a configured Supabase project.');
    const path = userId + '/' + crypto.randomUUID() + '.webp';
    const { error } = await (await client()).storage.from('notera-avatars').upload(path, blob, {
      contentType: 'image/webp',
      upsert: false,
    });
    if (error) throw new Error(error.message);
    return path;
  },
  deleteAccount: () => rpc<void>('kn_account_delete'),
  deleteAvatar: async (path: string) => {
    if (!hosted) return;
    const { error } = await (await client()).storage.from('notera-avatars').remove([path]);
    if (error) throw new Error(error.message);
  },
  signOut: async (localOnly = false) => {
    if (!hosted) return;
    const { error } = await (await client()).auth.signOut(localOnly ? { scope: 'local' } : undefined);
    if (error) throw new Error(error.message);
  },
};
export function observe(book: string, refresh: () => void) {
  let stopped = false,
    unsubscribe = () => {};
  if (hosted)
    void client()
      .then((sb) => {
        if (stopped) return;
        const channel = sb
          .channel('notebook-' + book)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'koottu_changes', filter: 'book_id=eq.' + book },
            refresh,
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') refresh();
          });
        unsubscribe = () => {
          void sb.removeChannel(channel);
        };
      })
      .catch(() => {});
  const tick = () => {
    if (!document.hidden) refresh();
  };
  const interval = window.setInterval(tick, hosted ? 12000 : 2000);
  window.addEventListener('focus', tick);
  document.addEventListener('visibilitychange', tick);
  return () => {
    stopped = true;
    unsubscribe();
    clearInterval(interval);
    window.removeEventListener('focus', tick);
    document.removeEventListener('visibilitychange', tick);
  };
}
export async function putFile(path: string, blob: Blob) {
  await session();
  if (hosted) {
    const { error } = await (await client()).storage
      .from('koottu-notes')
      .upload(path, blob, { contentType: blob.type, upsert: false });
    if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(error.message);
  } else {
    const res = await fetch('/_koottu/file/' + path, {
      method: 'PUT',
      body: blob,
      headers: { 'Content-Type': blob.type },
    });
    if (!res.ok && res.status !== 409)
      throw new Error((await res.json()).error || 'Upload failed. Try again.');
  }
}
export async function fileURL(path: string): Promise<string> {
  if (path.startsWith('sample:')) return '/samples/' + path.slice(7).split('/').pop();
  if (!hosted) return '/_koottu/file/' + path;
  const { data, error } = await (await client()).storage.from('koottu-notes').download(path);
  if (error) throw new Error(error.message);
  return URL.createObjectURL(data);
}
export async function avatarURL(path: string): Promise<string> {
  if (!hosted) throw new Error('Profile pictures require a configured Supabase project.');
  const { data, error } = await (await client()).storage.from('notera-avatars').download(path);
  if (error) throw new Error(error.message);
  return URL.createObjectURL(data);
}
export function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}
