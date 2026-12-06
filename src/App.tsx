import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Book,
  BookMarked,
  BookOpen,
  BookPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CircleDashed,
  Copy,
  Files,
  FileText,
  Grid2X2,
  Layers2,
  Menu,
  MessageCircle,
  NotebookPen,
  Plus,
  Upload,
  UserRound,
  UserRoundPlus,
  X,
} from 'lucide-react';
import { api, avatarURL, errorMessage, hosted, observe } from './api';
import {
  assetsFor,
  availability,
  children,
  plural,
  emptyNotebook,
  type Book as Notebook,
  type BookLink,
  type Kind,
  type NoteNode,
  type NoteRequest,
} from './data';
import { Empty, FileImageView, Modal, Prism, SubjectIcon } from './ui';
import UploadDialog from './Upload';
import Reader from './Reader';
import { suggestionsFor } from './curriculum';
import ProfileSettings from './ProfileSettings';
import { demoNotebook } from './demo';

type Tab = 'Overview' | 'All pages' | 'Requests';
type Action =
  | { type: 'invite' | 'members' | 'switch' | 'create' | 'join' }
  | { type: 'add'; kind: Kind; parent: string | null }
  | { type: 'upload' | 'request'; topic: string; page: number | null };
type Nav = { subject: string; chapter: string; topic: string };
const storageKey = 'koottu.active';
function readNav(b: Notebook): Nav {
  let saved: Partial<Nav> = {};
  try {
    saved = JSON.parse(localStorage.getItem('koottu.nav.' + b.id) || '{}');
  } catch {
    /* Older bookmarks may be incomplete. */
  }
  const subject =
    children(b, null, 'subject').find((n) => n.id === saved.subject) || children(b, null, 'subject')[0];
  const chapters = subject ? children(b, subject.id, 'chapter') : [];
  const chapter = chapters.find((n) => n.id === saved.chapter) || chapters[0];
  const topic = chapter ? children(b, chapter.id, 'topic').find((n) => n.id === saved.topic) : null;
  return { subject: subject?.id || '', chapter: chapter?.id || '', topic: topic?.id || '' };
}
const inviteToken = () =>
  new URLSearchParams(location.hash.slice(1)).get('join') ||
  new URLSearchParams(location.search).get('invite');
function parseInviteCode(value: string) {
  try {
    const url = new URL(value);
    return new URLSearchParams(url.hash.slice(1)).get('join') || url.searchParams.get('invite') || value.trim();
  } catch {
    return value.trim();
  }
}
function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase() || 'S'
  );
}
function Avatar({ name, index = 0, path }: { name: string; index?: number; path?: string | null }) {
  const [src, setSrc] = useState('');
  const srcRef = useRef('');
  useEffect(() => {
    let active = true;
    srcRef.current = '';
    if (!path || !hosted) {
      setSrc('');
      return;
    }
    void avatarURL(path).then((url) => {
      if (active) {
        srcRef.current = url;
        setSrc(url);
      }
      else URL.revokeObjectURL(url);
    }).catch(() => {
      if (active) setSrc('');
    });
    return () => {
      active = false;
      if (srcRef.current) URL.revokeObjectURL(srcRef.current);
    };
  }, [path]);
  return (
    <span className={'avatar tone-' + (index % 4)}>
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}
function RequestBadge({ request, onClick, readOnly }: { request: NoteRequest; onClick: () => void; readOnly?: boolean }) {
  const label = request.page_number ? 'Page ' + request.page_number + ' requested' : 'Notes requested';
  if (readOnly) return <span className="request-chip"><CircleDashed size={13} />{label}</span>;
  return (
    <button className="request-chip" onClick={onClick}>
      <CircleDashed size={13} />
      {request.page_number ? 'Page ' + request.page_number + ' requested' : 'Notes requested'}
    </button>
  );
}
function TopicCard({
  book,
  topic,
  read,
  contribute,
  readOnly = false,
}: {
  book: Notebook;
  topic: NoteNode;
  read: () => void;
  contribute: (page: number | null) => void;
  readOnly?: boolean;
}) {
  const assets = assetsFor(book, topic.id),
    requests = book.requests.filter((r) => r.topic_id === topic.id);
  const first = assets.find((a) => a.thumbnail);
  return (
    <article className="topic-card">
      <button
        className={'topic-preview ' + (!first ? 'blank-preview' : '')}
        onClick={read}
        aria-label={'Read ' + topic.title + ' notes'}
      >
        {first?.thumbnail ? (
          <FileImageView path={first.thumbnail} alt={'Handwritten notes on ' + topic.title} />
        ) : (
          <span className="empty-sheet">
            {assets.length ? <FileText size={32} /> : <NotebookPen size={32} strokeWidth={1.2} />}
          </span>
        )}
      </button>
      <div className="topic-info">
        <span className="eyebrow">TOPIC {String(topic.position).padStart(2, '0')}</span>
        <h3>
          <button onClick={read}>{topic.title}</button>
        </h3>
        <div className="topic-details">
          <span className="availability">
            <Files size={14} />
            {availability(assets)}
          </span>
          {requests.map((r) => (
            <RequestBadge key={r.id} request={r} onClick={() => contribute(r.page_number)} readOnly={readOnly} />
          ))}
        </div>
        {requests.some((r) => r.note) && (
          <p className="request-description">
            {requests
              .map((r) => r.note)
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
      <button className="round-link" aria-label={'Open ' + topic.title} onClick={read}>
        <ChevronRight size={18} />
      </button>
    </article>
  );
}
function ActionForm({
  action,
  book,
  inline = false,
  defaultName = '',
  onClose,
  onDone,
}: {
  action: Action;
  book: Notebook;
  inline?: boolean;
  defaultName?: string;
  onClose: () => void;
  onDone: (id?: string) => Promise<void>;
}) {
  const create = action.type === 'create',
    join = action.type === 'join',
    add = action.type === 'add',
    request = action.type === 'request';
  const [name, setName] = useState(defaultName || localStorage.getItem('koottu.name') || ''),
    [title, setTitle] = useState(''),
    [inviteCode, setInviteCode] = useState('');
  const suggestions = action.type === 'add' ? suggestionsFor(book, action.kind, action.parent) : [];
  const filtered = suggestions.filter((choice) => choice.toLowerCase().includes(title.trim().toLowerCase()));
  const [num, setNum] = useState(action.type === 'request' && action.page ? String(action.page) : ''),
    [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const heading = create
    ? 'Create a notebook'
    : join
      ? 'Join notebook'
      : add
        ? 'Add ' + action.kind
        : request
          ? action.page
            ? 'Request a page'
            : 'Request topic notes'
          : '';
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      let id: string | undefined;
      if (create || join) {
        if (!name.trim()) throw new Error('Enter your display name.');
        if (create && !title.trim()) throw new Error('Enter a notebook name.');
        if (join && !parseInviteCode(inviteToken() || inviteCode)) throw new Error('Enter an invite code or open an invite link.');
        id = create
          ? await api.create(title.trim(), name.trim())
          : await api.join(parseInviteCode(inviteToken() || inviteCode), name.trim());
        localStorage.setItem('koottu.name', name.trim());
      } else if (add) {
        if (!title.trim()) throw new Error('Enter a name.');
        id = await api.add(book.id, action.parent, action.kind, title.trim());
      } else if (request)
        await api.request(action.topic, action.page === null ? null : Number(num), message.trim());
      await onDone(id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const form = (
    <form onSubmit={submit}>
      {create && !inline && <p className="modal-sub">Start a shared notebook for your class.</p>}
      {join && (
        <p className="modal-sub">Your friend invited you to a shared notebook. Add your name to join.</p>
      )}
      {(create || join) && (
        <label className="field">
          Display name
          <input
            autoFocus={!inline && (!join || Boolean(inviteToken()))}
            required
            maxLength={60}
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      {(create || add) && (
        <label className="field">
          {create
            ? 'Notebook name'
            : action.type === 'add'
              ? action.kind[0].toUpperCase() + action.kind.slice(1) + ' name'
              : ''}
          <input
            required
            maxLength={create ? 100 : 120}
            autoFocus={add}
            value={title}
            placeholder={
              create ? 'Class 12 Science' : action.type === 'add' ? 'Enter a ' + action.kind + ' name' : ''
            }
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      )}
      {join && !inviteToken() && (
        <label className="field">
          Study group invite code or link
          <input
            autoFocus={!inline}
            required
            value={inviteCode}
            onChange={(event) => setInviteCode(event.target.value)}
            placeholder="Paste an invite code or link"
          />
        </label>
      )}
      {add && filtered.length > 0 && (
        <fieldset className="curriculum-choices">
          <legend>Class 12 NCERT suggestions</legend>
          <div>
            {filtered.map((choice) => (
              <button
                type="button"
                key={choice}
                aria-pressed={choice === title}
                onClick={() => setTitle(choice)}
              >
                {choice}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {request && (
        <>
          <p className="modal-sub">{book.nodes.find((n) => n.id === action.topic)?.title}</p>
          {action.page !== null && (
            <label className="field">
              Page number
              <input
                type="number"
                min={1}
                max={999}
                required
                value={num}
                onChange={(e) => setNum(e.target.value)}
              />
            </label>
          )}
          <label className="field">
            Note to friends <small>(optional)</small>
            <input
              maxLength={240}
              placeholder="e.g. For Friday’s class"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-foot">
        {!inline && (
          <button type="button" disabled={busy} className="btn secondary" onClick={onClose}>
            Cancel
          </button>
        )}
        <button type="submit" disabled={busy} className="btn primary">
          {busy
            ? 'Saving…'
            : create
              ? 'Create notebook'
              : join
                ? 'Join notebook'
                : add
                  ? 'Add ' + action.kind
                  : 'Send request'}
        </button>
      </div>
    </form>
  );
  return inline ? (
    form
  ) : (
    <Modal title={heading} onClose={onClose} locked={busy}>
      {form}
    </Modal>
  );
}
function Invite({ book, onClose }: { book: Notebook; onClose: () => void }) {
  const [copied, setCopied] = useState(false),
    [invitation, setInvitation] = useState(() =>
      book.invitations.find((i) => !i.revoked_at && Date.parse(i.expires_at) > Date.now()) || null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    input = useRef<HTMLInputElement>(null);
  const token = invitation?.token || book.invite_token;
  const link = token ? location.origin + location.pathname + '#join=' + token : '';
  const owner = book.owner_id === book.me;
  async function create() {
    setBusy(true);
    setError('');
    try {
      const created = await api.createInvite(book.id);
      setInvitation({ ...created, revoked_at: null });
      setCopied(false);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    if (!invitation) return;
    setBusy(true);
    setError('');
    try {
      await api.revokeInvite(book.id, invitation.id);
      setInvitation(null);
      setCopied(false);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      input.current?.select();
      setCopied(document.execCommand('copy'));
    }
  }
  return (
    <Modal title="Invite friends" onClose={onClose}>
      <p className="modal-sub">Invite classmates to the private study group {book.title}. Links expire after 14 days.</p>
      <label className="field">
        Study group invite link
        <input ref={input} value={link} readOnly onFocus={(e) => e.target.select()} placeholder="Create an invite link" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="invite-actions">
        {link ? (
          <button className="btn primary" onClick={() => void copy()}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy link'}
          </button>
        ) : owner ? (
          <button className="btn primary" disabled={busy} onClick={() => void create()}>
            {busy ? 'Creating…' : 'Create invite link'}
          </button>
        ) : (
          <p className="modal-sub">Ask the group owner to create a fresh invite link.</p>
        )}
        {link && <a className="btn secondary" href={'https://wa.me/?text=' + encodeURIComponent('Join our ' + book.title + ' study group on Notera: ' + link)} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> WhatsApp
        </a>}
        {owner && invitation && (
          <button className="text-button danger-button" disabled={busy} onClick={() => void revoke()}>Revoke link</button>
        )}
      </div>
    </Modal>
  );
}
function GroupManager({
  book,
  onClose,
  onInvite,
  onRefresh,
  onLeft,
}: {
  book: Notebook;
  onClose: () => void;
  onInvite: () => void;
  onRefresh: () => Promise<void>;
  onLeft: () => void;
}) {
  const [title, setTitle] = useState(book.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const owner = book.owner_id === book.me;
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.updateGroup(book.id, title.trim());
      await onRefresh();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    setBusy(true);
    setError('');
    try {
      await api.revokeInvite(book.id, id);
      await onRefresh();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function removeMember(id: string) {
    if (!window.confirm('Remove this member from the study group?')) return;
    setBusy(true);
    setError('');
    try {
      await api.removeMember(book.id, id);
      await onRefresh();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    const message = owner
      ? 'Delete this study group and all its notes, requests, and attachments? This cannot be undone.'
      : 'Leave this study group? You will lose access to its notes and attachments.';
    if (!window.confirm(message)) return;
    setBusy(true);
    setError('');
    try {
      if (owner) await api.deleteGroup(book.id);
      else await api.leaveGroup(book.id);
      onLeft();
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }
  return (
    <Modal title="Study group settings" onClose={onClose} locked={busy}>
      <form onSubmit={(event) => void save(event)}>
        <label className="field">
          Group name
          <input disabled={!owner || busy} required maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        {owner && <button className="btn secondary" disabled={busy || title.trim() === book.title} type="submit">Save group name</button>}
      </form>
      <div className="group-manager-section">
        <div className="section-head compact"><div><span className="section-kicker">AUTHORISED MEMBERS</span><h2>{plural(book.members.length, 'member')}</h2></div></div>
        <div className="member-list">
          {book.members.map((member, index) => (
            <div key={member.id}>
              <Avatar name={member.name} index={index} path={member.avatar_path} />
              <strong>{member.name}</strong>
              {member.id === book.owner_id && <small>Owner</small>}
              {member.id === book.me && <small>You</small>}
              {owner && member.id !== book.me && (
                <button className="text-button danger-button" disabled={busy} onClick={() => void removeMember(member.id)}>Remove</button>
              )}
            </div>
          ))}
        </div>
      </div>
      {owner && book.invitations.length > 0 && (
        <div className="group-manager-section">
          <div className="section-head compact"><div><span className="section-kicker">INVITATIONS</span><h2>Manage invite links</h2></div></div>
          <div className="invitation-list">
            {book.invitations.map((invite) => (
              <div key={invite.id}>
                <span>{invite.revoked_at ? 'Revoked' : 'Expires ' + new Date(invite.expires_at).toLocaleDateString()}</span>
                {!invite.revoked_at && <button className="text-button danger-button" disabled={busy} onClick={() => void revoke(invite.id)}>Revoke</button>}
              </div>
            ))}
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="modal-foot group-manager-actions">
        <button className="btn secondary" onClick={onInvite} disabled={busy}><UserRoundPlus size={16} /> Invite</button>
        <button className="text-button danger-button" onClick={() => void leave()} disabled={busy}>{owner ? 'Delete group' : 'Leave group'}</button>
      </div>
    </Modal>
  );
}
export default function App({
  user = null,
  demoMode = false,
  onExitDemo,
  onExploreDemo,
}: {
  user?: User | null;
  demoMode?: boolean;
  onExitDemo?: () => void;
  onExploreDemo?: () => void;
}) {
  const [book, setBook] = useState<Notebook>(() => demoMode ? demoNotebook : emptyNotebook),
    [nav, setNav] = useState<Nav>(() => readNav(demoMode ? demoNotebook : emptyNotebook)),
    [tab, setTab] = useState<Tab>('Overview');
  const [modal, setModal] = useState<Action | null>(() => !demoMode && inviteToken() ? { type: 'join' } : null);
  const [drawer, setDrawer] = useState(false),
    [books, setBooks] = useState<BookLink[]>([]),
    [notice, setNotice] = useState(''),
    [syncError, setSyncError] = useState(''),
    [profileOpen, setProfileOpen] = useState(false);
  const [loading, setLoading] = useState(!demoMode && Boolean(localStorage.getItem(storageKey)) && !inviteToken());
  const active = useRef(''),
    generation = useRef(0);
  const me = book.members.find((m) => m.id === book.me);
  const subjects = children(book, null, 'subject'),
    subject = subjects.find((s) => s.id === nav.subject) || subjects[0];
  const chapters = subject ? children(book, subject.id, 'chapter') : [];
  const chapter = chapters.find((c) => c.id === nav.chapter) || chapters[0];
  const topics = chapter ? children(book, chapter.id, 'topic') : [];
  const topic = topics.find((t) => t.id === nav.topic);
  const assets = book.assets.filter((a) => topics.some((t) => t.id === a.topic_id)),
    requests = book.requests.filter((r) => topics.some((t) => t.id === r.topic_id));
  const activate = useCallback(async (id: string) => {
    if (demoMode) return demoNotebook;
    const seq = ++generation.current;
    const data = await api.state(id);
    if (seq !== generation.current) return data;
    active.current = id;
    localStorage.setItem(storageKey, id);
    setNav(readNav(data));
    setTab('Overview');
    setBook(data);
    setSyncError('');
    return data;
  }, [demoMode]);
  const refresh = useCallback(async () => {
    if (demoMode) return;
    const id = active.current;
    if (!id) return;
    try {
      const data = await api.state(id);
      if (active.current === id) {
        setBook((current) => (current.id === id && current.revision <= data.revision ? data : current));
        setSyncError('');
      }
    } catch (err) {
      if (active.current === id) setSyncError(errorMessage(err));
    }
  }, [demoMode]);
  useEffect(() => {
    if (demoMode) return;
    const restore = localStorage.getItem(storageKey);
    if (restore && !inviteToken())
      void activate(restore)
        .catch((e) => setSyncError(errorMessage(e)))
        .finally(() => setLoading(false));
  }, [activate, demoMode]);
  useEffect(() => {
    if (book.id && !demoMode) return observe(book.id, () => void refresh());
  }, [book.id, refresh, demoMode]);
  useEffect(() => {
    if (book.id && !loading && !demoMode) localStorage.setItem('koottu.nav.' + book.id, JSON.stringify(nav));
  }, [nav, book.id, loading, demoMode]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 3200);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    document.title = book.id
      ? (topic?.title || chapter?.title || book.title) + ' · Notera'
      : 'Notera';
  }, [topic, chapter, book.id, book.title]);
  useEffect(() => {
    const back = () => {
      if (inviteToken()) {
        setModal({ type: 'join' });
        return;
      }
      setNav((n) => ({ ...n, topic: history.state?.koottuTopic || '' }));
      setModal(null);
      setDrawer(false);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [drawer]);
  function select(s: string, c: string) {
    setNav({ subject: s, chapter: c, topic: '' });
    setTab('Overview');
    setDrawer(false);
    window.scrollTo(0, 0);
    history.replaceState({}, '', location.pathname);
  }
  function read(id: string) {
    history.pushState({ koottuTopic: id }, '', location.pathname);
    setNav((n) => ({ ...n, topic: id }));
    window.scrollTo(0, 0);
  }
  function goBack() {
    if (history.state?.koottuTopic) history.back();
    else setNav((n) => ({ ...n, topic: '' }));
    setTab('Overview');
  }
  function act(a: Action) {
    if (demoMode && a.type !== 'members') return;
    setDrawer(false);
    setModal(a);
    if (a.type === 'switch') {
      void api
        .list()
        .then(setBooks)
        .catch((err) => {
          setSyncError(errorMessage(err));
        });
    }
  }
  function close() {
    if (modal?.type === 'join') {
      history.replaceState({}, '', location.pathname);
      const id = localStorage.getItem(storageKey);
      if (id && !book.id) void activate(id).catch((e) => setSyncError(errorMessage(e)));
    }
    setModal(null);
  }
  function groupLeft() {
    active.current = '';
    localStorage.removeItem(storageKey);
    setBook(emptyNotebook);
    setModal(null);
    setLoading(false);
    void api.list().then(setBooks).catch((err) => setSyncError(errorMessage(err)));
  }
  async function done(id?: string) {
    if (demoMode) return;
    if (!book.id || modal?.type === 'create' || modal?.type === 'join') {
      await activate(id!);
      history.replaceState({}, '', location.pathname);
      setModal(null);
      setNotice(modal?.type === 'join' ? 'You joined the notebook.' : 'Notebook created.');
    } else {
      await refresh();
      if (modal?.type === 'add' && id) {
        if (modal.kind === 'subject') select(id, '');
        if (modal.kind === 'chapter') select(modal.parent!, id);
        setNotice('Added to the notebook.');
      } else setNotice('Request saved.');
      setModal(null);
    }
  }
  const openAdd = (kind: Kind, parent: string | null) => act({ type: 'add', kind, parent });
  const contribute = (id: string, page: number | null) => act({ type: 'upload', topic: id, page });
  const currentTopic = modal && 'topic' in modal ? book.nodes.find((n) => n.id === modal.topic) : null;
  const optics = subject?.title.toLowerCase() === 'physics' && chapter?.title.toLowerCase() === 'ray optics';
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand-area">
          {book.id && (
            <button
              className="icon-btn mobile-menu"
              aria-label="Open notebook navigation"
              onClick={() => setDrawer(true)}
            >
              <Menu size={23} />
            </button>
          )}
          <button
            className="brand"
            onClick={() => {
              if (subject) select(subject.id, chapter?.id || '');
            }}
            aria-label="Notera home"
          >
            <img src="/notebook.svg" alt="" />
            <span>Notera</span>
          </button>
        </div>
        {demoMode ? (
          <div className="top-actions">
            <span className="demo-label">Read-only demo</span>
            <button className="btn secondary" onClick={onExitDemo}>Exit demo</button>
          </div>
        ) : book.id ? (
          <div className="top-actions">
            <button className="members-link" onClick={() => act({ type: 'members' })}>
              <span className="avatar-stack">
                {book.members.slice(0, 3).map((m, i) => (
                  <Avatar key={m.id} name={m.name} index={i} path={m.avatar_path} />
                ))}
              </span>
              <span>{plural(book.members.length, 'member')} · group settings</span>
            </button>
            <span className="toolbar-rule" />
            <button className="btn primary invite" onClick={() => act({ type: 'invite' })}>
              <UserRoundPlus size={16} />
              Invite friends
            </button>
            <button className="icon-btn account-button" aria-label="Profile settings" onClick={() => setProfileOpen(true)}>
              <UserRound size={18} />
            </button>
          </div>
        ) : (
          <div className="top-actions">
            <button className="btn secondary" onClick={() => act({ type: 'switch' })}>
              <BookOpen size={16} />
              Your study groups
            </button>
            <button className="icon-btn account-button" aria-label="Profile settings" onClick={() => setProfileOpen(true)}>
              <UserRound size={18} />
            </button>
          </div>
        )}
      </header>
      {!book.id ? (
        <main className="welcome">
          {loading ? (
            <div className="empty" role="status">
              <BookOpen />
              <h3>Opening your notebook…</h3>
            </div>
          ) : (
            <section className="welcome-card">
              <div className="welcome-art" aria-hidden="true">
                <div className="paper-stack">
                  <div className="paper-cover">
                    <BookOpen />
                    <span>Class notes</span>
                  </div>
                </div>
              </div>
              <div className="welcome-copy">
                <span className="eyebrow">KNOWLEDGE, TOGETHER.</span>
                <h1>Create a study group</h1>
                <p>
                  Collect notes with your classmates. Add your subjects, invite friends, and fill in missing
                  pages together.
                </p>
                {syncError && (
                  <p className="error" role="alert">
                    {syncError}{' '}
                    <button className="text-button" onClick={() => act({ type: 'switch' })}>
                      Open your notebooks
                    </button>
                  </p>
                )}
                <ActionForm inline action={{ type: 'create' }} book={book} defaultName={user?.user_metadata.display_name || ''} onClose={close} onDone={done} />
                <button className="text-button demo-home-link" onClick={() => act({ type: 'join' })}>
                  <UserRoundPlus size={15} /> Join a study group with an invite code
                </button>
                {onExploreDemo && <button className="text-button demo-home-link" onClick={onExploreDemo}><BookOpen size={15} /> Explore demo</button>}
              </div>
            </section>
          )}
        </main>
      ) : (
        <div className="layout">
          {drawer && (
            <button
              className="drawer-shade"
              onClick={() => setDrawer(false)}
              aria-label="Close notebook navigation"
            />
          )}
          <aside className={'sidebar' + (drawer ? ' opened' : '')} aria-label="Notebook navigation">
            <div className="sidebar-top">
              <div className="side-label">
                YOUR STUDY GROUP
                <button
                  className="icon-btn drawer-close"
                  aria-label="Close menu"
                  onClick={() => setDrawer(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <button
                className="notebook-cover"
                onClick={() => act({ type: 'switch' })}
                aria-label={'Switch notebook, ' + book.title}
              >
                <div className="cover-rings" />
                <span className="cover-top">
                  <BookMarked size={18} strokeWidth={1.4} />
                  <ChevronsUpDown size={15} />
                </span>
                <strong>{book.title}</strong>
                <span className="cover-caption">Private study group</span>
              </button>
              <div className="side-label subject-label">
                SUBJECTS
                <button
                  className="icon-btn"
                  aria-label="Add subject"
                  onClick={() => openAdd('subject', null)}
                  disabled={demoMode}
                >
                  <Plus size={16} />
                </button>
              </div>
              <nav className="tree">
                {subjects.map((s) => (
                  <div key={s.id} className="tree-group">
                    <button
                      className={'subject-button' + (s.id === subject?.id ? ' selected' : '')}
                      onClick={() => select(s.id, children(book, s.id, 'chapter')[0]?.id || '')}
                    >
                      <SubjectIcon name={s.title} />
                      <span>{s.title}</span>
                      {s.id === subject?.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                    {s.id === subject?.id && (
                      <div className="chapter-tree">
                        {chapters.map((c) => (
                          <button
                            className={'chapter-choice' + (c.id === chapter?.id ? ' active' : '')}
                            key={c.id}
                            onClick={() => select(s.id, c.id)}
                          >
                            <span className="chapter-dot" />
                            {c.title}
                          </button>
                        ))}
                        <button className="add-chapter" onClick={() => openAdd('chapter', s.id)} disabled={demoMode}>
                          <Plus size={13} />
                          Add chapter
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </nav>
            </div>
            <div className="sidebar-bottom">
              <button className="new-notebook" onClick={() => act({ type: 'create' })} disabled={demoMode}>
                <BookPlus size={17} />
                New notebook
                <Plus size={15} />
              </button>
              <div className="profile">
                <span className="profile-avatar">{me ? <Avatar name={me.name} path={me.avatar_path} /> : <UserRound size={18} />}</span>
                <div>
                  <strong>{me?.name}</strong>
                  <small>{user?.email || 'Study group member'}</small>
                </div>
              </div>
            </div>
          </aside>
          <main className="main">
            <div className="content">
              <nav className="breadcrumb" aria-label="Breadcrumb">
                <BookOpen size={15} />
                <button onClick={() => act({ type: 'switch' })}>{book.title}</button>
                {subject && (
                  <>
                    <ChevronRight />
                    <button onClick={() => select(subject.id, chapter?.id || '')}>{subject.title}</button>
                  </>
                )}
                {chapter && (
                  <>
                    <ChevronRight />
                    <button className="crumb-current" onClick={() => select(subject!.id, chapter.id)}>
                      {chapter.title}
                    </button>
                  </>
                )}
              </nav>
              {syncError && (
                <div className="sync-error" role="alert">
                  {syncError}
                  <button
                    onClick={() => {
                      void refresh();
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
              {loading ? (
                <div className="empty">
                  <BookOpen />
                  <h3>Opening your notebook…</h3>
                </div>
              ) : topic ? (
                <Reader
                  book={book}
                  topic={topic}
                  back={goBack}
                  upload={(page) => contribute(topic.id, page)}
                  request={(page) => act({ type: 'request', topic: topic.id, page })}
                  readOnly={demoMode}
                />
              ) : chapter ? (
                <>
                  <section className="hero">
                    <div className="hero-grid" />
                    <div className="hero-copy">
                      <div className="chapter-tag">
                        <span />
                        CHAPTER {String(chapter.position).padStart(2, '0')}
                      </div>
                      <h1>{chapter.title}</h1>
                      <div className="hero-stats">
                        <span>
                          <Layers2 />
                          {plural(topics.length, 'topic')}
                        </span>
                        <i />
                        <span>
                          <Files />
                          {plural(assets.filter((a) => a.page_number !== null).length, 'page')}
                        </span>
                        {assets.some((a) => a.page_number === null) && (
                          <>
                            <i />
                            <span>
                              <FileText />
                              {plural(assets.filter((a) => a.page_number === null).length, 'PDF')}
                            </span>
                          </>
                        )}
                        <i />
                        <span>
                          <CircleDashed />
                          {plural(requests.length, 'open request')}
                        </span>
                      </div>
                    </div>
                    {optics ? (
                      <Prism />
                    ) : (
                      <div className="chapter-art">
                        <BookOpen strokeWidth={0.7} />
                      </div>
                    )}
                  </section>
                  <div className="tabs" role="tablist" aria-label="Chapter views">
                    {(['Overview', 'All pages', 'Requests'] as Tab[]).map((t, i) => {
                      const Icon = [Grid2X2, Files, CircleDashed][i];
                      return (
                        <button
                          key={t}
                          role="tab"
                          aria-selected={tab === t}
                          className={tab === t ? 'active' : ''}
                          onClick={() => setTab(t)}
                        >
                          <Icon size={16} />
                          {t}
                          {t === 'Requests' && requests.length > 0 && (
                            <span className="count">{requests.length}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <section className="tab-content" role="tabpanel">
                    <div className="section-head">
                      <div>
                        <span className="section-kicker">
                          {tab === 'Overview'
                            ? 'CHAPTER OVERVIEW'
                            : tab === 'All pages'
                              ? 'CHAPTER LIBRARY'
                              : 'CONTRIBUTIONS'}
                        </span>
                        <h2>
                          {tab === 'Overview'
                            ? 'Topics'
                            : tab === 'All pages'
                              ? 'All pages'
                              : 'Open requests'}
                        </h2>
                      </div>
                      {tab === 'Overview' && !demoMode && (
                        <button className="btn secondary" onClick={() => openAdd('topic', chapter.id)}>
                          <Plus size={16} />
                          Add topic
                        </button>
                      )}
                    </div>
                    {tab === 'Overview' ? (
                      <div className="topics">
                        {topics.map((t) => (
                          <TopicCard
                            key={t.id}
                            book={book}
                            topic={t}
                            read={() => read(t.id)}
                            contribute={(page) => contribute(t.id, page)}
                            readOnly={demoMode}
                          />
                        ))}
                        {!topics.length && (
                          <Empty title="Add the first topic">
                            <p>Group the pages for one lesson together.</p>
                            {!demoMode && <button className="btn primary" onClick={() => openAdd('topic', chapter.id)}>
                              Add topic
                            </button>}
                          </Empty>
                        )}
                      </div>
                    ) : tab === 'All pages' ? (
                      assets.length ? (
                        <div className="page-grid">
                          {topics.flatMap((t) =>
                            assetsFor(book, t.id).map((a) => (
                              <button className="page-tile" key={a.id} onClick={() => read(t.id)}>
                                {a.thumbnail ? (
                                  <FileImageView
                                    alt={t.title + ' page ' + a.page_number}
                                    path={a.thumbnail}
                                  />
                                ) : (
                                  <FileText size={30} />
                                )}
                                <span>{a.page_number ? 'Page ' + a.page_number : 'PDF attachment'}</span>
                                <strong>{t.title}</strong>
                              </button>
                            )),
                          )}
                        </div>
                      ) : (
                        <Empty title="No pages yet">
                          <p>Open a topic to add class notes.</p>
                        </Empty>
                      )
                    ) : requests.length ? (
                      <div className="request-list">
                        {requests.map((r) => (
                          <div className="request-row" key={r.id}>
                            <div className="request-icon">
                              <CircleDashed size={22} />
                            </div>
                            <div>
                              <small>{book.nodes.find((n) => n.id === r.topic_id)?.title}</small>
                              <h3>
                                {r.page_number
                                  ? 'Page ' + r.page_number + ' requested'
                                  : 'Topic notes requested'}
                              </h3>
                              {r.note && <p>{r.note}</p>}
                            </div>
                            {!demoMode && <button
                              className="btn secondary"
                              onClick={() => contribute(r.topic_id, r.page_number)}
                            >
                              <Upload size={15} />
                              {r.page_number ? 'Add page ' + r.page_number : 'Add notes'}
                            </button>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty title="No open requests">
                        <p>Request missing notes from a topic’s reader.</p>
                      </Empty>
                    )}
                  </section>
                </>
              ) : (
                <>
                  <div className="simple-title">
                    <span className="eyebrow">{subject ? 'SUBJECT' : 'NOTEBOOK'}</span>
                    <h1>{subject?.title || book.title}</h1>
                  </div>
                  <Empty title={subject ? 'Add the first chapter' : 'Add your first subject'}>
                    <p>
                      {subject
                        ? 'Keep related topics together in a chapter.'
                        : 'Organize your class notes by subject, chapter, and topic.'}
                    </p>
                    {!demoMode && <button
                      className="btn primary"
                      onClick={() => (subject ? openAdd('chapter', subject.id) : openAdd('subject', null))}
                    >
                      <Plus size={16} />
                      {subject ? 'Add chapter' : 'Add subject'}
                    </button>}
                  </Empty>
                </>
              )}
            </div>
          </main>
        </div>
      )}
      {modal &&
        (modal.type === 'add' ||
          modal.type === 'join' ||
          modal.type === 'create' ||
          modal.type === 'request') && (
          <ActionForm key={JSON.stringify(modal)} action={modal} book={book} defaultName={user?.user_metadata.display_name || ''} onClose={close} onDone={done} />
        )}
      {modal?.type === 'upload' && currentTopic && (
        <UploadDialog
          book={book}
          topic={currentTopic}
          page={modal.page}
          onClose={close}
          onSaved={() => {
            setModal(null);
            void refresh();
            setNotice('Notes added to the notebook.');
          }}
        />
      )}
      {modal?.type === 'invite' && <Invite book={book} onClose={close} />}
      {modal?.type === 'members' && !demoMode && (
        <GroupManager
          book={book}
          onClose={close}
          onInvite={() => act({ type: 'invite' })}
          onRefresh={refresh}
          onLeft={groupLeft}
        />
      )}
      {modal?.type === 'members' && demoMode && (
        <Modal title="Demo study group" onClose={close}>
          <p className="modal-sub">Sample members only. This read-only demo is separate from all private accounts.</p>
          <div className="member-list">{book.members.map((member, index) => <div key={member.id}><Avatar name={member.name} index={index} /><strong>{member.name}</strong></div>)}</div>
        </Modal>
      )}
      {modal?.type === 'switch' && (
        <Modal title="Your study groups" onClose={close}>
          <div className="book-list">
            {books.map((b) => (
              <button
                key={b.id}
                onClick={() =>
                  void activate(b.id)
                    .then(() => {
                      setModal(null);
                      setDrawer(false);
                    })
                    .catch((e) => setSyncError(errorMessage(e)))
                }
              >
                <Book size={18} />
                {b.title}
                {b.id === book.id && <Check size={16} />}
              </button>
            ))}
            {!books.length && (
              <p className="modal-sub">Create a study group or open a classmate’s invite link to join one.</p>
            )}
          </div>
          <button className="btn primary" onClick={() => act({ type: 'create' })}>
            <BookPlus size={16} />
            Create notebook
          </button>
          <button className="btn secondary" onClick={() => act({ type: 'join' })}>
            <UserRoundPlus size={16} />
            Join with invite code
          </button>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      {profileOpen && !demoMode && (
        <ProfileSettings
          email={user?.email || ''}
          onClose={() => setProfileOpen(false)}
          onSignOut={() => setProfileOpen(false)}
        />
      )}
    </div>
  );
}
