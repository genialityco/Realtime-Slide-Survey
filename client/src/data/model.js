// Pure helpers shared by the data layer (no Firebase imports).

export class AppError extends Error {}

export const randomId = (length = 8) => {
  const alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
};

// ── Slides ─────────────────────────────────────────────────────────────────

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 12;
const CHARTS = ['bar', 'column', 'pie', 'donut'];
const POSITIONS = ['right', 'left', 'top', 'bottom'];
const ALIGNS = ['left', 'center', 'right', 'justify'];
const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const color = (value, fallback) => (/^#[0-9a-f]{3,8}$/i.test(String(value)) ? String(value) : fallback);

/** Relative paths, http(s) URLs (e.g. Firebase Storage) or embedded images (local development). */
export function validImageUrl(url) {
  const s = String(url ?? '').trim();
  return /^(\/|https?:\/\/)[\w\-./:%?=&~+@,!]*$/.test(s) || /^data:image\/(png|jpe?g|webp|gif);base64,[\w+/=]+$/.test(s);
}

/** Text boxes that can have their own colour and size; all options of a poll share 'options'. */
export const TEXT_BOXES = ['title', 'body', 'question', 'options'];
export const TEXT_SIZE = { min: 0.4, max: 3 };

/** Per-box overrides { title: { color, size }, … }; boxes without overrides are left out. */
function textStyles(texts = {}) {
  const out = {};
  for (const box of TEXT_BOXES) {
    const t = texts?.[box];
    if (!t) continue;
    const entry = {};
    if (t.color && /^#[0-9a-f]{3,8}$/i.test(String(t.color))) entry.color = String(t.color);
    if (t.size !== undefined && t.size !== null && Number(t.size) !== 1) entry.size = clamp(t.size, TEXT_SIZE.min, TEXT_SIZE.max, 1);
    if (Object.keys(entry).length) out[box] = entry;
  }
  return out;
}

function slideStyle(style = {}) {
  const image = String(style.backgroundImage ?? '').trim();
  if (image && !validImageUrl(image)) throw new AppError('La imagen de fondo no es válida');
  return {
    background: color(style.background, '#ffffff'),
    textColor: color(style.textColor, '#123f47'),
    accent: color(style.accent, '#2aa3b3'),
    chartType: CHARTS.includes(style.chartType) ? style.chartType : 'bar',
    backgroundImage: image,
    overlay: clamp(style.overlay, 0, 0.85, 0),
    contentTop: clamp(style.contentTop, 0, 50, 0),
    textScale: clamp(style.textScale, 0.6, 1.6, 1),
    textAlign: ALIGNS.includes(style.textAlign) ? style.textAlign : 'left',
    texts: textStyles(style.texts),
  };
}

/** Photo of a poll option (URL string), or null. */
function optionImage(url) {
  if (!url) return null;
  if (!validImageUrl(url)) throw new AppError('La foto de una opción no es válida');
  return String(url).trim();
}

function slideImage(image) {
  if (!image?.url) return null;
  if (!validImageUrl(image.url)) throw new AppError('La imagen de la diapositiva no es válida');
  return {
    url: String(image.url).trim(),
    position: POSITIONS.includes(image.position) ? image.position : 'right',
    size: clamp(image.size, 15, 60, 35),
  };
}

/**
 * Validates and normalises the whole presentation. Option ids are kept (votes reference them) and new
 * options get fresh ids; letters A, B, C… are always derived from the order.
 */
export function normalizeSlides(slides) {
  if (!Array.isArray(slides) || slides.length === 0) throw new AppError('La presentación necesita al menos una diapositiva');
  const ids = new Set();
  return slides.map((s, i) => {
    const id = typeof s.id === 'string' && /^[\w-]{1,40}$/.test(s.id) && !ids.has(s.id) ? s.id : randomId(10);
    ids.add(id);
    const type = s.type === 'content' ? 'content' : 'poll';
    const optionIds = new Set();
    const options =
      type === 'poll'
        ? (s.options ?? [])
            .map((o) => ({ id: o.id, text: String(o.text ?? '').trim(), image: optionImage(o.image) }))
            .filter((o) => o.text || o.image) // an option may be just a photo
            .map((o) => {
              const oid = typeof o.id === 'string' && /^[\w-]{1,20}$/.test(o.id) && !optionIds.has(o.id) ? o.id : randomId(6);
              optionIds.add(oid);
              return o.image ? { id: oid, text: o.text, image: o.image } : { id: oid, text: o.text };
            })
        : [];
    if (type === 'poll' && options.length < MIN_OPTIONS) {
      throw new AppError(`La diapositiva ${i + 1} necesita al menos ${MIN_OPTIONS} opciones con texto o foto`);
    }
    if (options.length > MAX_OPTIONS) throw new AppError(`La diapositiva ${i + 1} tiene más de ${MAX_OPTIONS} opciones`);
    return {
      id,
      type,
      title: String(s.title ?? '').trim(),
      body: String(s.body ?? ''),
      question: String(s.question ?? '').trim(),
      options,
      style: slideStyle(s.style),
      image: slideImage(s.image),
      ...winnersField(type, s.winners),
    };
  });
}

/** «Winners» content slide: { winners: { from: [pollSlideId…] } } (see withWinners). Other slides have no field. */
function winnersField(type, winners) {
  if (type !== 'content' || !Array.isArray(winners?.from)) return {};
  const from = winners.from.filter((id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id)).slice(0, 20);
  return from.length ? { winners: { from } } : {};
}

const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0]);
const votos = (n) => `${n} ${n === 1 ? 'voto' : 'votos'}`;

/**
 * A «winners» slide filled in from the live tallies (`polls`, as the admin views have them): who got the most
 * votes in each of its polls (ties included), each person once — so one who won two questions shows up once —
 * as photo cards under «¡Los ganadores son …!». Before any vote, and for every other slide, the slide as is.
 */
export function withWinners(slide, polls) {
  if (!slide?.winners?.from?.length) return slide;
  const perPoll = slide.winners.from
    .map((id) => polls.find((p) => p.slideId === id))
    .filter(Boolean)
    .map((p) => {
      const max = Math.max(0, ...p.options.map((o) => o.votes));
      return { winners: max ? p.options.filter((o) => o.votes === max) : [], votes: max };
    });
  const people = [];
  for (const { winners } of perPoll) for (const w of winners) if (!people.some((p) => p.id === w.id)) people.push(w);
  if (!people.length) return slide;
  const lines = perPoll.map(({ winners, votes }, k) =>
    winners.length
      ? `Pregunta ${k + 1}: **${listOf(winners.map((w) => w.text))}** · ${votos(votes)}${winners.length > 1 ? ' cada uno (empate)' : ''}`
      : `Pregunta ${k + 1}: sin votos`,
  );
  const names = listOf(people.map((p) => p.text));
  return {
    ...slide,
    body: lines.join('\n'),
    question: people.length > 1 ? `¡Los ganadores son ${names}!` : `¡Quien gana es ${names}!`,
    image: null,
    winnerCards: people.map(({ id, text, image }) => ({ id, text, image: image ?? null })),
  };
}

// ── Registration ───────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Validates the registration form; returns { nombre, cedula, correo }. */
export function normalizeAttendee({ nombre, cedula, correo, consentimiento } = {}) {
  const out = {
    nombre: String(nombre ?? '').trim().replace(/\s+/g, ' '),
    cedula: String(cedula ?? '').replace(/[\s.\-]/g, ''),
    correo: String(correo ?? '').trim().toLowerCase(),
  };
  if (out.nombre.length < 3 || out.nombre.length > 120) throw new AppError('Escribe tu nombre completo.');
  if (!/^\d{5,15}$/.test(out.cedula)) throw new AppError('La cédula debe tener solo números (5 a 15 dígitos).');
  if (!EMAIL_RE.test(out.correo) || out.correo.length > 160) throw new AppError('El correo no es válido.');
  if (consentimiento !== true) throw new AppError('Debes autorizar el tratamiento de tus datos personales.');
  return out;
}

/** Vote counts of one poll from its votes ({ opcion }[]). */
export function tally(sessionId, poll, votes) {
  const byOption = {};
  for (const v of votes) byOption[v.opcion] = (byOption[v.opcion] ?? 0) + 1;
  const options = poll.options.map((o) => ({ ...o, votes: byOption[o.id] ?? 0 }));
  return {
    sessionId,
    slideId: poll.id,
    pollInstanceId: `${sessionId}:${poll.id}`,
    total: options.reduce((sum, o) => sum + o.votes, 0),
    options,
  };
}

/** Compact form of a tally that the audience can read: { total, counts: { A: n, … } }. */
export const publicResults = (t) => ({
  total: t.total,
  counts: Object.fromEntries(t.options.map((o) => [o.id, o.votes])),
});

/** Re-attaches option texts to published results. */
export const withOptions = (poll, results) => ({
  slideId: poll.id,
  total: results.total,
  options: poll.options.map((o) => ({ ...o, votes: results.counts?.[o.id] ?? 0 })),
});
