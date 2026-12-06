import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  ChevronUp,
  ChevronDown,
  FileText,
  Images,
  Paperclip,
  Trash2,
  Upload as UploadIcon,
} from 'lucide-react';
import { api, errorMessage, putFile } from './api';
import { uuid, type Book, type NoteNode } from './data';
import { Modal } from './ui';
type Draft = { id: string; file: File; preview: string; page: string; pdf: boolean };
type Prepared = { full: Blob; thumb?: Blob; sentFull?: boolean; sentThumb?: boolean };
async function preparePhoto(file: File): Promise<Prepared> {
  const image = new Image(),
    url = URL.createObjectURL(file);
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('This photo could not be opened. Choose a JPEG, PNG, or WebP photo.');
    }
    const resize = async (max: number, quality: number) => {
      const ratio = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not prepare this photo.');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return new Promise<Blob>((ok, fail) =>
        canvas.toBlob(
          (b) => (b ? ok(b) : fail(new Error('Could not prepare this photo.'))),
          'image/jpeg',
          quality,
        ),
      );
    };
    return { full: await resize(3000, 0.9), thumb: await resize(320, 0.78) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
export default function Upload({
  book,
  topic,
  page,
  onClose,
  onSaved,
}: {
  book: Book;
  topic: NoteNode;
  page: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>([]),
    [error, setError] = useState(''),
    [status, setStatus] = useState('');
  const busy = Boolean(status);
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null),
    pdf = useRef<HTMLInputElement>(null);
  const cached = useRef(new Map<string, Prepared>()),
    urls = useRef(new Set<string>()),
    batch = useRef(uuid());
  useEffect(() => {
    const all = urls.current;
    return () => {
      all.forEach(URL.revokeObjectURL);
    };
  }, []);
  const existing = book.assets
    .filter((a) => a.topic_id === topic.id && a.page_number !== null)
    .map((a) => a.page_number!);
  function add(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length + drafts.length > 32) {
      setError('Choose up to 32 files at a time.');
      return;
    }
    if (
      files.some(
        (f) =>
          f.size > 25 * 1024 * 1024 ||
          f.size === 0 ||
          !(f.type.startsWith('image/') || f.type === 'application/pdf'),
      )
    ) {
      setError('Choose nonempty photos or PDFs up to 25 MB each.');
      return;
    }
    let number = page ?? Math.max(0, ...existing) + 1;
    const taken = new Set([...existing, ...drafts.filter((d) => !d.pdf).map((d) => Number(d.page))]);
    const items = files.map((file) => {
      while (taken.has(number)) number++;
      const isPdf = file.type === 'application/pdf';
      const preview = isPdf ? '' : URL.createObjectURL(file);
      if (preview) urls.current.add(preview);
      const d = { id: uuid(), file, preview, page: isPdf ? '' : String(number), pdf: isPdf };
      if (!isPdf) taken.add(number++);
      return d;
    });
    setDrafts([...drafts, ...items]);
    setError('');
  }
  function move(i: number, j: number) {
    const next = [...drafts];
    [next[i], next[j]] = [next[j], next[i]];
    const numbers = drafts.filter((d) => !d.pdf).map((d) => d.page);
    let k = 0;
    setDrafts(next.map((d) => (d.pdf ? d : { ...d, page: numbers[k++] })));
  }
  function remove(d: Draft) {
    setDrafts(drafts.filter((x) => x.id !== d.id));
    cached.current.delete(d.id);
    if (d.preview) {
      URL.revokeObjectURL(d.preview);
      urls.current.delete(d.preview);
    }
  }
  async function save() {
    if (busy || !drafts.length) return;
    setError('');
    const nums = drafts.filter((d) => !d.pdf).map((d) => Number(d.page));
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 999) || new Set(nums).size !== nums.length) {
      setError('Give each photo a different page number from 1 to 999.');
      return;
    }
    try {
      const files = [];
      for (const [i, d] of drafts.entries()) {
        setStatus('Uploading ' + (i + 1) + ' of ' + drafts.length + '…');
        let p = cached.current.get(d.id);
        if (!p) {
          p = d.pdf ? { full: d.file } : await preparePhoto(d.file);
          cached.current.set(d.id, p);
        }
        const base = book.id + '/' + book.me + '/' + d.id,
          path = base + (d.pdf ? '.pdf' : '.jpg'),
          thumbnail = d.pdf ? null : base + '-thumb.jpg';
        if (!p.sentFull) {
          await putFile(path, p.full);
          p.sentFull = true;
        }
        if (thumbnail && p.thumb && !p.sentThumb) {
          await putFile(thumbnail, p.thumb);
          p.sentThumb = true;
        }
        files.push({ path, thumbnail, page_number: d.pdf ? null : Number(d.page), filename: d.file.name });
      }
      setStatus('Saving notes…');
      await api.commit(topic.id, batch.current, files);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStatus('');
    }
  }
  return (
    <Modal title={page ? 'Add page ' + page : 'Add notes'} onClose={onClose} locked={busy} wide>
      <p className="modal-sub">{topic.title}</p>
      <input
        ref={camera}
        type="file"
        className="sr-only"
        accept="image/*"
        capture="environment"
        aria-label="Take a photo"
        onChange={add}
      />
      <input
        ref={gallery}
        type="file"
        className="sr-only"
        accept="image/*"
        multiple
        aria-label="Choose photos"
        onChange={add}
      />
      <input
        ref={pdf}
        type="file"
        className="sr-only"
        accept="application/pdf"
        multiple
        aria-label="Choose PDFs"
        onChange={add}
      />
      <div className="upload-options">
        <button disabled={busy} onClick={() => camera.current?.click()}>
          <Camera />
          Camera
        </button>
        <button disabled={busy} onClick={() => gallery.current?.click()}>
          <Images />
          Gallery
        </button>
        <button disabled={busy} onClick={() => pdf.current?.click()}>
          <Paperclip />
          Attach PDF
        </button>
      </div>
      {drafts.length === 0 ? (
        <p className="hint">Choose photos to preview and number your pages, or attach a PDF.</p>
      ) : (
        <div className="drafts">
          {drafts.map((d, i) => (
            <div className="draft" key={d.id}>
              {d.pdf ? <FileText size={30} /> : <img src={d.preview} alt={'Preview of ' + d.file.name} />}
              <div className="draft-name">
                <strong>{d.file.name}</strong>
                {d.pdf ? (
                  <small>PDF attachment</small>
                ) : (
                  <label>
                    Page{' '}
                    <input
                      disabled={busy}
                      type="number"
                      min="1"
                      max="999"
                      aria-label={'Page number for ' + d.file.name}
                      value={d.page}
                      onChange={(e) =>
                        setDrafts(drafts.map((x) => (x.id === d.id ? { ...x, page: e.target.value } : x)))
                      }
                    />
                  </label>
                )}
              </div>
              <div className="draft-tools">
                <button
                  className="icon-btn"
                  disabled={busy || i === 0}
                  onClick={() => move(i, i - 1)}
                  aria-label={'Move ' + d.file.name + ' up'}
                >
                  <ChevronUp />
                </button>
                <button
                  className="icon-btn"
                  disabled={busy || i === drafts.length - 1}
                  onClick={() => move(i, i + 1)}
                  aria-label={'Move ' + d.file.name + ' down'}
                >
                  <ChevronDown />
                </button>
                <button
                  className="icon-btn"
                  disabled={busy}
                  onClick={() => remove(d)}
                  aria-label={'Remove ' + d.file.name}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-foot">
        <button className="btn secondary" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy || !drafts.length} onClick={() => void save()}>
          <UploadIcon size={16} />
          {status || 'Save notes'}
        </button>
      </div>
    </Modal>
  );
}
