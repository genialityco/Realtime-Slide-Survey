import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TEXT_SIZE } from '../data/model.js';
import { FORMATS } from '../rich-text.js';

const LABELS = { title: 'Título superior', body: 'Texto', question: 'Pregunta', options: 'Opciones' };
const STEP = 0.1;
const round = (n) => Math.round(n * 100) / 100;

/** A toolbar floating just above (or below) `anchor`, an element of the editor canvas. */
export function FloatingBar({ anchor, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const placeRef = useRef(null);
  // Texts above the box may grow while typing: re-place after every render (no-op when unchanged).
  useLayoutEffect(() => placeRef.current?.());

  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const h = ref.current?.offsetHeight ?? 40;
      const w = ref.current?.offsetWidth ?? 320;
      const above = r.top - h - 10;
      const next = {
        top: Math.round(above > 8 ? above : r.bottom + 10),
        left: Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8))),
      };
      setPos((p) => (p && p.top === next.top && p.left === next.left ? p : next));
    };
    placeRef.current = place;
    place();
    const observer = new ResizeObserver(place);
    observer.observe(anchor);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor]);

  if (!anchor) return null;
  return createPortal(
    <div
      ref={ref}
      className="float-toolbar"
      style={pos ?? { visibility: 'hidden' }}
      // Keep the focus (and the selection) in the text being edited; file pickers and inputs still work.
      onMouseDown={(e) => !e.target.closest('input, label, select') && e.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  );
}

/**
 * Floating toolbar over the text box being edited on the editor canvas: bold / italic / highlight, colour and
 * size of that box (all options of a poll share theirs). `extra`: more controls (e.g. the option's photo).
 */
export default function TextToolbar({ anchor, box, label, value, defaultColor, onFormat, onStyle, onReset, onDelete, extra }) {
  const size = value?.size ?? 1;
  const setSize = (n) => onStyle({ size: round(Math.max(TEXT_SIZE.min, Math.min(TEXT_SIZE.max, n))) });

  return (
    <FloatingBar anchor={anchor}>
      <span className="float-toolbar__label">{label ?? LABELS[box]}</span>
      <button title="Negrita (Ctrl+B)" onClick={() => onFormat(FORMATS.bold.marker)}>
        <b>B</b>
      </button>
      <button title="Cursiva (Ctrl+I)" onClick={() => onFormat(FORMATS.italic.marker)}>
        <i>I</i>
      </button>
      <button title="Resaltado" onClick={() => onFormat(FORMATS.highlight.marker)}>
        <mark>R</mark>
      </button>
      <span className="float-toolbar__sep" />
      <input
        type="color"
        title={box === 'options' ? 'Color de todas las opciones' : 'Color del texto'}
        value={normalizeHex(value?.color ?? defaultColor)}
        onChange={(e) => onStyle({ color: e.target.value })}
      />
      <span className="float-toolbar__sep" />
      <button title="Más pequeño" disabled={size <= TEXT_SIZE.min} onClick={() => setSize(size - STEP)}>
        A−
      </button>
      <span className="float-toolbar__size" title={box === 'options' ? 'Tamaño de todas las opciones' : 'Tamaño'}>
        {Math.round(size * 100)}%
      </span>
      <button title="Más grande" disabled={size >= TEXT_SIZE.max} onClick={() => setSize(size + STEP)}>
        A+
      </button>
      {(value?.color || value?.size) && (
        <button title="Volver al color y tamaño del diseño" onClick={onReset}>
          ↺
        </button>
      )}
      {extra && (
        <>
          <span className="float-toolbar__sep" />
          {extra}
        </>
      )}
      {onDelete && (
        <>
          <span className="float-toolbar__sep" />
          <button className="danger" title="Quitar esta opción" onClick={onDelete}>
            ✕
          </button>
        </>
      )}
    </FloatingBar>
  );
}

/** <input type="color"> only accepts #rrggbb. */
function normalizeHex(c) {
  const s = String(c ?? '#000000');
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${[...s.slice(1)].map((x) => x + x).join('')}`;
  if (/^#[0-9a-f]{8}$/i.test(s)) return s.slice(0, 7);
  return '#000000';
}
