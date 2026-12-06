import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, FilePlus2, FileText, Maximize2, Minus, Plus, Upload } from 'lucide-react';
import { assetsFor, availability, type Asset, type Book, type NoteNode } from './data';
import { fileURL, errorMessage } from './api';
import { FileImageView, Modal } from './ui';
export function PdfView({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const [url, setUrl] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true,
      src = '';
    void fileURL(asset.path)
      .then((u) => {
        src = u;
        if (active) setUrl(u);
        else if (u.startsWith('blob:')) URL.revokeObjectURL(u);
      })
      .catch((e) => setError(errorMessage(e)));
    return () => {
      active = false;
      if (src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  }, [asset.path]);
  return (
    <Modal wide title={asset.filename} onClose={onClose}>
      {error ? (
        <p role="alert">{error}</p>
      ) : url ? (
        <>
          <a className="btn secondary" href={url} target="_blank" rel="noreferrer">
            Open PDF in new tab
          </a>
          <iframe className="pdf-view" src={url} title={asset.filename} />
        </>
      ) : (
        <p>Opening PDF…</p>
      )}
    </Modal>
  );
}
export default function Reader({
  book,
  topic,
  back,
  upload,
  request,
  readOnly = false,
}: {
  book: Book;
  topic: NoteNode;
  back: () => void;
  upload: (page: number | null) => void;
  request: (page: number | null) => void;
  readOnly?: boolean;
}) {
  const assets = assetsFor(book, topic.id),
    requests = book.requests.filter((r) => r.topic_id === topic.id);
  const images = assets.filter((a) => a.page_number !== null),
    pdfs = assets.filter((a) => a.page_number === null);
  const last = Math.max(0, ...images.map((a) => a.page_number!), ...requests.map((r) => r.page_number || 0));
  const [zoom, setZoom] = useState<Asset | null>(null),
    [level, setLevel] = useState(1),
    [pdf, setPdf] = useState<Asset | null>(null);
  const pages = [];
  for (let n = 1; n <= last; n++) {
    const number = n,
      asset = images.find((a) => a.page_number === n),
      r = requests.find((q) => q.page_number === n);
    if (asset)
      pages.push(
        <article className="reader-page" key={n}>
          <div className="reader-head">
            <strong>Page {n}</strong>
            <button
              className="text-button"
              onClick={() => {
                setZoom(asset);
                setLevel(1.5);
              }}
            >
              <Maximize2 size={15} />
              Zoom in
            </button>
          </div>
          <FileImageView
            path={asset.path}
            alt={topic.title + ', page ' + n}
            onClick={() => {
              setZoom(asset);
              setLevel(1.5);
            }}
          />
        </article>,
      );
    else
      pages.push(
        <div className="gap" key={n}>
          <FilePlus2 size={23} />
          <div>
            <strong>
              Page {n} {r ? 'requested' : 'is missing'}
            </strong>
            {r?.note && <small>{r.note}</small>}
          </div>
          {readOnly ? (
            <span className="demo-only">Read-only demo</span>
          ) : (
            <button className="btn secondary" onClick={() => (r ? upload(number) : request(number))}>
              {r ? 'Add page ' : 'Request page '}
              {n}
            </button>
          )}
        </div>,
      );
  }
  const whole = requests.find((r) => r.page_number === null);
  return (
    <section className="reader">
      <button className="text-button back" onClick={back}>
        <ArrowLeft size={16} />
        Chapter overview
      </button>
      <div className="reader-title">
        <div>
          <span className="eyebrow">TOPIC {String(topic.position).padStart(2, '0')}</span>
          <h1>{topic.title}</h1>
          <p>
            <BookOpen size={16} />
            {availability(assets)}
          </p>
        </div>
        {!readOnly && (
          <button className="btn primary" onClick={() => upload(null)}>
            <Plus size={17} />
            Add notes
          </button>
        )}
      </div>
      {whole && (
        <div className="gap">
          <FilePlus2 />
          <div>
            <strong>Notes requested</strong>
            <small>{whole.note}</small>
          </div>
          {!readOnly && (
            <button className="btn secondary" onClick={() => upload(null)}>
              <Upload size={15} />
              Add notes
            </button>
          )}
        </div>
      )}
      {!assets.length && !requests.length && (
        <div className="empty">
          <BookOpen size={30} />
          <h3>This topic is waiting for notes</h3>
          {!readOnly && <button className="btn secondary" onClick={() => request(null)}>Request topic notes</button>}
        </div>
      )}
      {pages}
      {pdfs.map((a) => (
        <button key={a.id} className="pdf-row" onClick={() => setPdf(a)}>
          <FileText size={22} />
          <span>{a.filename}</span>
          <small>Open PDF</small>
        </button>
      ))}
      {!readOnly && (
        <button className="btn secondary reader-request" onClick={() => request(Math.min(last + 1, 999))}>
          <FilePlus2 size={16} />
          Request a page
        </button>
      )}
      {zoom && (
        <Modal wide title={'Page ' + zoom.page_number} onClose={() => setZoom(null)}>
          <div className="zoom-control">
            <button
              className="icon-btn"
              aria-label="Zoom out"
              disabled={level <= 1}
              onClick={() => setLevel((v) => v - 0.5)}
            >
              <Minus />
            </button>
            <span>{Math.round(level * 100)}%</span>
            <button
              className="icon-btn"
              aria-label="Zoom in further"
              disabled={level >= 4}
              onClick={() => setLevel((v) => v + 0.5)}
            >
              <Plus />
            </button>
          </div>
          <div className="zoom-scroll">
            <div style={{ width: 100 * level + '%' }}>
              <FileImageView path={zoom.path} alt={topic.title + ', enlarged page ' + zoom.page_number} />
            </div>
          </div>
        </Modal>
      )}
      {pdf && <PdfView asset={pdf} onClose={() => setPdf(null)} />}
    </section>
  );
}
