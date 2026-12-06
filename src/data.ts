export type Kind = 'subject' | 'chapter' | 'topic';
export interface NoteNode {
  id: string;
  parent_id: string | null;
  kind: Kind;
  title: string;
  position: number;
}
export interface Asset {
  id: string;
  topic_id: string;
  page_number: number | null;
  path: string;
  thumbnail: string | null;
  filename: string;
}
export interface NoteRequest {
  id: string;
  topic_id: string;
  page_number: number | null;
  note: string;
}
export interface Book {
  id: string;
  title: string;
  invite_token: string | null;
  owner_id: string;
  me: string;
  revision: number;
  members: { id: string; name: string; avatar_path: string | null }[];
  invitations: { id: string; token: string; expires_at: string; revoked_at: string | null }[];
  nodes: NoteNode[];
  assets: Asset[];
  requests: NoteRequest[];
}
export interface BookLink {
  id: string;
  title: string;
}
export const children = (book: Book, parent: string | null, kind: Kind) =>
  book.nodes.filter((n) => n.parent_id === parent && n.kind === kind).sort((a, b) => a.position - b.position);
export const assetsFor = (book: Book, topic: string) =>
  book.assets
    .filter((a) => a.topic_id === topic)
    .sort((a, b) => (a.page_number ?? Infinity) - (b.page_number ?? Infinity));
export const plural = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's');
export function availability(assets: Asset[]) {
  const pages = assets.flatMap((a) => (a.page_number === null ? [] : [a.page_number]));
  const pdfs = assets.length - pages.length;
  const gaps = pages.some((n, i) => n !== i + 1);
  const pageText = pages.length
    ? gaps && pages.length <= 4
      ? (pages.length === 1 ? 'Page ' : 'Pages ') +
        new Intl.ListFormat('en', { type: 'conjunction' }).format(pages.map(String)) +
        ' available'
      : plural(pages.length, 'page') + ' available'
    : '';
  return (
    [pageText, pdfs ? plural(pdfs, 'PDF') + ' attached' : ''].filter(Boolean).join(' · ') || 'No pages yet'
  );
}
export const emptyNotebook: Book = {
  id: '',
  title: '',
  invite_token: '',
  owner_id: '',
  me: '',
  revision: 0,
  members: [],
  invitations: [],
  nodes: [],
  assets: [],
  requests: [],
};
export function uuid() {
  // getRandomValues also works on a phone using an HTTP LAN address.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
