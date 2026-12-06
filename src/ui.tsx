import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Atom, BookOpen, Dna, FileImage, FlaskConical, FolderOpen, Pi, X } from 'lucide-react';
import { fileURL } from './api';
export function SubjectIcon({ name, size = 19 }: { name: string; size?: number }) {
  const Icon =
    (
      { physics: Atom, chemistry: FlaskConical, biology: Dna, mathematics: Pi } as Record<string, typeof Atom>
    )[name.toLowerCase()] || BookOpen;
  return <Icon size={size} strokeWidth={1.7} />;
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      d.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={'modal' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !locked) {
          const r = ref.current.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            onClose();
        }
      }}
      aria-label={title}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon-btn" onClick={onClose} disabled={locked} aria-label="Close dialog">
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function FileImageView({
  path,
  alt,
  className = '',
  onClick,
}: {
  path: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}) {
  const [url, setUrl] = useState(''),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true,
      objectUrl = '';
    setUrl('');
    setFailed(false);
    const fetchFile = () => {
      void fileURL(path)
        .then((src) => {
          objectUrl = src;
          if (active) setUrl(src);
          else if (src.startsWith('blob:')) URL.revokeObjectURL(src);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          fetchFile();
        }
      },
      { rootMargin: '120px' },
    );
    if (ref.current) observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
      if (objectUrl.startsWith('blob:')) URL.revokeObjectURL(objectUrl);
    };
  }, [path, attempt]);
  return (
    <div ref={ref} className={'file-image ' + className}>
      {failed ? (
        <button className="text-button" onClick={() => retry((n) => n + 1)}>
          Retry image
        </button>
      ) : url ? (
        <img src={url} alt={alt} loading="lazy" onError={() => setFailed(true)} onClick={onClick} />
      ) : (
        <FileImage size={24} aria-hidden="true" />
      )}
    </div>
  );
}
export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <FolderOpen size={32} strokeWidth={1.4} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Prism() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(devicePixelRatio, 3);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(canvas.width / 350, canvas.height / 185);
      const line = (pts: number[][], color: string, width = 1, dash: number[] = []) => {
        ctx.beginPath();
        ctx.setLineDash(dash);
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
        ctx.setLineDash([]);
      };
      const shape = (pts: number[][], fill: string, stroke: string) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      };
      const ink = '#385a83';
      // A triangular prism in perspective. The refracted rays diverge as they leave its second face.
      shape(
        [
          [117, 143],
          [172, 35],
          [225, 142],
        ],
        'rgba(210,221,232,.42)',
        ink,
      );
      shape(
        [
          [172, 35],
          [198, 23],
          [253, 128],
          [225, 142],
        ],
        'rgba(201,215,229,.47)',
        ink,
      );
      shape(
        [
          [117, 143],
          [225, 142],
          [253, 128],
          [146, 131],
        ],
        'rgba(177,196,217,.31)',
        ink,
      );
      line(
        [
          [146, 131],
          [198, 23],
        ],
        '#72869a',
        0.8,
        [3, 3],
      );
      for (let i = 0; i < 13; i++) {
        const f = i / 14;
        line(
          [
            [177 + f * 42, 41 + f * 86],
            [194 + f * 45, 34 + f * 86],
          ],
          'rgba(56,85,117,.18)',
          0.65,
        );
      }
      line(
        [
          [16, 86],
          [147, 86],
          [201, 94],
        ],
        ink,
        1.8,
      );
      line(
        [
          [83, 82],
          [92, 86],
          [83, 90],
        ],
        ink,
        1.4,
      );
      for (let i = 0; i < 6; i++) {
        const x = 203 + i * 0.5,
          y = 93 + i * 0.9;
        line(
          [
            [147, 86],
            [x, y],
            [330, 103 + i * 7.2],
          ],
          ['#41658e', '#597da5', '#7294b3', '#8aa7c1', '#708ba5', '#5a728c'][i],
          1.3,
        );
      }
      line(
        [
          [38, 83],
          [38, 87],
        ],
        ink,
        0.8,
      );
      ctx.fillStyle = '#45617c';
      ctx.font = 'italic 13px Georgia';
      ctx.save();
      ctx.translate(32, 69);
      ctx.rotate(-0.08);
      ctx.fillText('Incident ray', 0, 0);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(237, 46);
      ctx.quadraticCurveTo(225, 45, 219, 58);
      ctx.strokeStyle = '#6d8398';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.font = 'italic 14px Georgia';
      ctx.save();
      ctx.translate(236, 42);
      ctx.rotate(-0.05);
      ctx.fillText('Glass prism', 0, 0);
      ctx.restore();
      line(
        [
          [107, 151],
          [231, 150],
        ],
        'rgba(70,90,115,.28)',
        0.8,
        [3, 4],
      );
    };
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    draw();
    return () => ro.disconnect();
  }, []);
  return (
    <canvas
      className="prism"
      ref={ref}
      role="img"
      aria-label="A ray of light passing through a triangular glass prism"
    />
  );
}
