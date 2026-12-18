// Premios Geniality on the published app, without deploying code: uploads the images to Firebase Storage
// and writes the slides into their own project (simposio_leucemias_2026/evento/proyectos/premios-geniality),
// then keeps the «winner» slides up to date from the votes. Other projects are never touched.
// Uses the public web config (client/.env.production.local); the project's rules are open.
//
//   node scripts/premios.mjs subir                 creates / updates the «Premios Geniality» project
//   node scripts/premios.mjs ganadores             writes the winners of the current (or last) session once
//   node scripts/premios.mjs ganadores --watch     …and keeps them updated while votes come in (Ctrl+C ends)
//   node scripts/premios.mjs importar <archivo>    creates a NEW project from a backup (e.g. the symposium slides)
//
// Options: --fotos <carpeta> (default D:/Escritorio/Imagenes/premios-2026), --forzar (upload while it is live),
//          --extra <nombres> (people without a photo in --fotos, comma separated; default Carlos,Cristian),
//          --proyecto <id> (default premios-geniality), --nombre <nombre> (importar).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase/app';
import { collection, doc, getDoc, getDocs, getFirestore, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { CATEGORIAS, REGLA_DE_ORO } from './premios/contenido.mjs';

const ROOT = 'simposio_leucemias_2026'; // the namespace the published app reads
const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, 'premios');
const BACKUPS = join(ASSETS, 'respaldos');
const STORAGE_DIR = `${ROOT}/imagenes/premios`;

const args = process.argv.slice(2);
const command = args[0];
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const FOTOS = option('fotos', 'D:/Escritorio/Imagenes/premios-2026');
const EXTRA = option('extra', 'Carlos,Cristian')
  .split(',')
  .map((t) => t.trim())
  .filter(Boolean);

// ── Firebase ───────────────────────────────────────────────────────────────

const envFile = join(HERE, '..', 'client', '.env.production.local');
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^VITE_\w+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  appId: env.VITE_FIREBASE_APP_ID,
});
const db = getFirestore(app);
const storage = getStorage(app);
const PROYECTO = option('proyecto', 'premios-geniality');
const proyectoRef = (pid) => doc(db, ROOT, 'evento', 'proyectos', pid);
const presentacionRef = proyectoRef(PROYECTO);
const eventoRef = doc(db, ROOT, 'evento');

/** Uploads bytes to Storage (once: an existing file at that path is reused) and returns its URL. */
async function upload(name, bytes, contentType, { reuse = true } = {}) {
  const r = ref(storage, `${STORAGE_DIR}/${name}`);
  if (reuse) {
    try {
      return await getDownloadURL(r);
    } catch {
      /* not uploaded yet */
    }
  }
  await uploadBytes(r, bytes, { contentType, cacheControl: 'public, max-age=31536000' });
  return getDownloadURL(r);
}

// ── Team photos and composed images (SVG with the PNG photos embedded) ─────

const NAMES = { juanc: 'Juan C', juanf: 'Juan F' };

/**
 * The team, in file order: «01 stefanny.jpg» → { id: 'stefanny', text: 'Stefanny', photo: 'data:image/jpeg;base64,…' }
 * (square photos framed on the face), then the --extra people without a photo ({ …, photo: null }).
 */
function loadTeam() {
  if (!existsSync(FOTOS)) throw new Error(`No existe la carpeta de fotos: ${FOTOS}`);
  const team = readdirSync(FOTOS)
    .map((file) => ({ file, m: file.match(/^\D*(\d+)\s*([a-z]+)\b.*\.(png|jpe?g)$/i) }))
    .filter(({ m }) => m)
    .sort((a, b) => Number(a.m[1]) - Number(b.m[1]))
    .map(({ file, m }) => {
      const id = m[2].toLowerCase();
      const type = m[3].toLowerCase() === 'png' ? 'image/png' : 'image/jpeg';
      return {
        id,
        text: NAMES[id] ?? id[0].toUpperCase() + id.slice(1),
        photo: `data:${type};base64,${readFileSync(join(FOTOS, file)).toString('base64')}`,
      };
    });
  for (const text of EXTRA) {
    const id = text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z0-9]/g, '');
    if (!team.some((p) => p.id === id)) team.push({ id, text, photo: null });
  }
  if (team.length < 2 || team.length > 12) throw new Error(`Se necesitan entre 2 y 12 personas (hay ${team.length})`);
  return team;
}

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const FACE = 400; // each photo is drawn as a circle of this diameter with a ring in the accent colour
const RING = 12;

/** The person's round photo with its ring (or, without a photo, their initial) at (x, y). */
const face = (p, x, y) => {
  const c = FACE / 2;
  const r = c - RING / 2;
  const clip = `f-${p.id}-${x}`;
  const inner = p.photo
    ? `<clipPath id="${clip}"><circle cx="${x + c}" cy="${y + c}" r="${r}"/></clipPath>` +
      `<image x="${x}" y="${y}" width="${FACE}" height="${FACE}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})" href="${p.photo}"/>`
    : `<circle cx="${x + c}" cy="${y + c}" r="${r}" fill="#1e3a6e"/>` +
      `<text x="${x + c}" y="${y + c + 6}" text-anchor="middle" dominant-baseline="central" font-family="Arial, sans-serif" font-weight="700" font-size="190" fill="#ffffff">${esc(p.text[0].toUpperCase())}</text>`;
  return `${inner}<circle cx="${x + c}" cy="${y + c}" r="${r}" fill="none" stroke="#38bdf8" stroke-width="${RING}"/>`;
};

/** One option's photo. */
const faceSvg = (p) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FACE} ${FACE}" width="${FACE}" height="${FACE}">${face(p, 0, 0)}</svg>`;

/** The winner(s) side by side, each with their name below (several may win in one category). */
function winnersSvg(winners) {
  const gap = 40;
  const h = FACE + 110;
  const w = winners.length * FACE + (winners.length - 1) * gap;
  const cells = winners.map((p, i) => {
    const x = i * (FACE + gap);
    return `${face(p, x, 0)}<text x="${x + FACE / 2}" y="${FACE + 70}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="64" fill="#ffffff">${esc(p.text)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${cells.join('')}</svg>`;
}

const svgBytes = (svg) => new TextEncoder().encode(svg);

// ── Slides ─────────────────────────────────────────────────────────────────

const STYLE = {
  background: '#0a1226',
  textColor: '#ffffff',
  accent: '#38bdf8',
  chartType: 'bar',
  backgroundImage: '', // set to the uploaded background
  overlay: 0,
  contentTop: 0,
  textScale: 1,
  textAlign: 'left',
};

const introId = (i) => `premio-${i + 1}-intro`;
const pollId = (i, k) => `premio-${i + 1}-p${k + 1}`; // one poll per question of the category
const pollIds = (i) => CATEGORIAS[i].preguntas.map((_, k) => pollId(i, k));
const winnerId = (i) => `premio-${i + 1}-ganador`;

const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0]);
const votos = (n) => `${n} ${n === 1 ? 'voto' : 'votos'}`;

/**
 * Winner slide: before any vote «¿Quiénes serán?», then whoever won each of the category's questions,
 * each person once (one who won two questions appears once, so there may be 3, 2 or 1 photos).
 * result: { perQuestion: [{ winners: [person…], votes }], people: [person…], url }.
 */
function winnerSlide(i, style, result) {
  const { kicker, revelado: titulo, descripcion } = CATEGORIAS[i];
  const base = {
    id: winnerId(i),
    type: 'content',
    title: `🏆 ${kicker} · ${titulo}`,
    options: [],
    style: { ...style, textScale: 1.35, contentTop: 14 },
  };
  if (!result?.people.length) {
    return { ...base, body: descripcion, question: '¿Quiénes serán? 🥁', image: null };
  }
  const { perQuestion, people } = result;
  const lines = perQuestion.map(({ winners, votes }, k) =>
    winners.length
      ? `Pregunta ${k + 1}: **${listOf(winners.map((w) => w.text))}** · ${votos(votes)}${winners.length > 1 ? ' cada uno (empate)' : ''}`
      : `Pregunta ${k + 1}: sin votos`,
  );
  const names = listOf(people.map((p) => p.text));
  return {
    ...base,
    title: `🏆 ${titulo}`,
    body: lines.join('\n'),
    question: people.length > 1 ? `¡Los ganadores son ${names}!` : `¡Quien gana es ${names}!`,
    image: { url: result.url, position: 'left', size: Math.min(60, 26 + 12 * (people.length - 1)) },
  };
}

async function buildSlides(team, urls) {
  const style = { ...STYLE, backgroundImage: urls.fondo };
  const imageOnly = (id, url) => ({
    id,
    type: 'content',
    title: '',
    body: '',
    question: '',
    options: [],
    style: { ...style, backgroundImage: url },
    image: null,
  });
  return [
    imageOnly('premios-portada', urls.portada),
    {
      id: 'premios-regla',
      type: 'content',
      title: 'PREMIOS GENIALITY 2026',
      body: REGLA_DE_ORO,
      question: '⭐ Regla de oro',
      options: [],
      style: { ...style, textScale: 1.35, contentTop: 14 },
      image: null,
    },
    ...CATEGORIAS.flatMap(({ titulo, premio, para, preguntas }, i) => [
      {
        id: introId(i),
        type: 'content',
        title: `Categoría oficial · ${titulo}`, // the slide shows kicker, body, then the big question
        body: para,
        question: premio,
        options: [],
        style: { ...style, textScale: 1.35, contentTop: 14 },
        image: null,
      },
      ...preguntas.map((pregunta, k) => ({
        id: pollId(i, k),
        type: 'poll',
        title: `${titulo} · Pregunta ${k + 1} de ${preguntas.length}`,
        body: '',
        question: pregunta,
        options: team.map(({ id, text, url }) => ({ id, text, image: url })),
        style,
        image: null,
      })),
      winnerSlide(i, style, null),
    ]),
    imageOnly('premios-cierre', urls.cierre),
  ];
}

const optionIdsOf = (slides) => Object.fromEntries(slides.map((s) => [s.id, s.options.map((o) => o.id)]));

// ── Commands ───────────────────────────────────────────────────────────────

async function subir() {
  const evento = (await getDoc(eventoRef)).data();
  if (evento?.status === 'live' && (evento.proyectoId || 'principal') === PROYECTO && !flag('forzar')) {
    throw new Error(`Este proyecto está en vivo («${evento.sessionLabel}»). Finaliza la sesión en /admin o usa --forzar.`);
  }

  // 1. Local backup of this project's previous version, if any (other projects are not touched).
  const current = (await getDoc(presentacionRef)).data();
  if (current?.slides?.length) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const { updatedAt, createdAt, ...data } = current;
    mkdirSync(BACKUPS, { recursive: true });
    const file = join(BACKUPS, `${PROYECTO}-${stamp}.json`);
    writeFileSync(file, JSON.stringify(data, null, 2));
    console.log(`Respaldo de la versión anterior (${current.slides.length} diapositivas): ${file}`);
  }

  // 2. Images.
  const team = loadTeam();
  console.log(`Equipo (${team.length}): ${team.map((p, i) => `${String.fromCharCode(65 + i)}. ${p.text}`).join(', ')}`);
  const jpg = (name) => readFileSync(join(ASSETS, name));
  const urls = {
    fondo: await upload('fondo.jpg', jpg('fondo.jpg'), 'image/jpeg', { reuse: false }),
    portada: await upload('portada.jpg', jpg('portada.jpg'), 'image/jpeg', { reuse: false }),
    cierre: await upload('cierre.jpg', jpg('cierre.jpg'), 'image/jpeg', { reuse: false }),
  };
  for (const p of team) p.url = await upload(`foto-${p.id}.svg`, svgBytes(faceSvg(p)), 'image/svg+xml', { reuse: false });
  console.log('Imágenes subidas a Storage.');

  // 3. Slides.
  const slides = await buildSlides(team, urls);
  await setDoc(presentacionRef, {
    nombre: current?.nombre ?? 'Premios Geniality',
    createdAt: current?.createdAt ?? serverTimestamp(),
    slides,
    optionIds: optionIdsOf(slides),
    imagenes: [
      { url: urls.fondo, name: 'Fondo Premios Geniality' },
      { url: urls.portada, name: 'Portada Premios Geniality' },
      { url: urls.cierre, name: 'Cierre Premios Geniality' },
    ],
    updatedAt: serverTimestamp(),
  });
  console.log(`Proyecto «${PROYECTO}»: ${slides.length} diapositivas (portada, regla de oro, ${CATEGORIAS.length} categorías con su presentación, preguntas y ganador, cierre).`);
}

/** Tallies the votes of the session and writes every winner slide (only when something changed). */
async function writeWinners(team, votes, uploaded) {
  const data = (await getDoc(presentacionRef)).data();
  const slides = data?.slides ?? [];
  if (!slides.some((s) => s.id === winnerId(0))) throw new Error('La presentación no es la de los premios: corre primero «subir».');
  const byPhoto = Object.fromEntries(team.map((p) => [p.id, p]));
  const summary = [];
  const next = [];
  for (const s of slides) {
    const i = CATEGORIAS.findIndex((_, j) => winnerId(j) === s.id);
    if (i < 0) {
      next.push(s);
      continue;
    }
    // The most voted person(s) of each question of the category.
    const perQuestion = pollIds(i).map((pid) => {
      const poll = slides.find((x) => x.id === pid);
      const counts = {};
      for (const v of votes) if (v.slideId === pid) counts[v.opcion] = (counts[v.opcion] ?? 0) + 1;
      const max = Math.max(0, ...Object.values(counts));
      const winners = max ? (poll?.options ?? []).filter((o) => counts[o.id] === max).map((o) => byPhoto[o.id] ?? o) : [];
      return { winners, votes: max };
    });
    const people = [];
    for (const { winners } of perQuestion) for (const w of winners) if (!people.some((p) => p.id === w.id)) people.push(w);
    let result = null;
    if (people.length) {
      const key = people.map((w) => w.id).join('-');
      uploaded[key] ??= await upload(`ganador-${key}.svg`, svgBytes(winnersSvg(people)), 'image/svg+xml');
      result = { perQuestion, people, url: uploaded[key] };
    }
    next.push(winnerSlide(i, s.style, result));
    summary.push(
      `${i + 1}. ${CATEGORIAS[i].revelado}: ${perQuestion.map(({ winners, votes: n }, k) => `P${k + 1} ${winners.length ? `${winners.map((w) => w.text).join(' = ')} (${n})` : '—'}`).join(' · ')}`,
    );
  }
  if (JSON.stringify(next) !== JSON.stringify(slides)) {
    await updateDoc(presentacionRef, { slides: next, updatedAt: serverTimestamp() });
    console.log(`\n[${new Date().toLocaleTimeString('es-CO')}] Ganadores actualizados:\n  ${summary.join('\n  ')}`);
  }
}

async function ganadores() {
  const evento = (await getDoc(eventoRef)).data();
  let sid = option('sesion', null);
  if (!sid) {
    // The live (or last) session of this project.
    if ((evento?.proyectoId || 'principal') === PROYECTO) sid = evento?.sessionId;
    else {
      const all = await getDocs(collection(db, ROOT, 'evento', 'sesiones'));
      sid = all.docs
        .filter((d) => d.data().proyectoId === PROYECTO)
        .sort((a, b) => (b.data().startedAt?.toMillis?.() ?? 0) - (a.data().startedAt?.toMillis?.() ?? 0))[0]?.id;
    }
  }
  if (!sid) throw new Error('Este proyecto no tiene sesiones. Inicia una en /admin.');
  const liveHere = evento?.sessionId === sid && evento?.status === 'live';
  console.log(`Sesión: ${sid} (${liveHere ? `en vivo · ${evento.sessionLabel}` : 'no está en vivo'})`);
  const team = loadTeam();
  const uploaded = {};
  const votos = collection(db, ROOT, 'evento', 'sesiones', sid, 'votos');
  if (!flag('watch')) {
    const snap = await getDocs(votos);
    await writeWinners(team, snap.docs.map((d) => d.data()), uploaded);
    console.log(`${snap.size} votos contados.`);
    return process.exit(0);
  }
  console.log('Escuchando votos… (Ctrl+C para terminar)');
  let timer = null;
  let busy = Promise.resolve();
  onSnapshot(
    votos,
    (snap) => {
      clearTimeout(timer);
      const votes = snap.docs.map((d) => d.data());
      timer = setTimeout(() => {
        busy = busy.then(() => writeWinners(team, votes, uploaded)).catch((e) => console.error('Error:', e.message));
      }, 1500);
    },
    (e) => console.error('Error:', e.message),
  );
  onSnapshot(eventoRef, (s) => {
    if (s.data()?.sessionId !== sid) {
      console.log('\nSe inició otra sesión: vuelve a correr el script para seguirla.');
      process.exit(0);
    }
  });
}

/** Creates a new project from a backup file; nothing existing is overwritten. */
async function importar() {
  const file = args[1];
  if (!file || !existsSync(file)) throw new Error('Indica el archivo de respaldo (scripts/premios/respaldos/…json)');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (!data.slides?.length) throw new Error('El archivo no tiene diapositivas.');
  const pid = `importado-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
  const nombre = option('nombre', `Importado de ${basename(file, '.json')}`);
  await setDoc(proyectoRef(pid), {
    nombre,
    slides: data.slides,
    optionIds: data.optionIds ?? optionIdsOf(data.slides),
    imagenes: data.imagenes ?? [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  console.log(`Nuevo proyecto «${nombre}» (${pid}) con ${data.slides.length} diapositivas.`);
}

const commands = { subir, ganadores, importar, restaurar: importar };
if (command === 'muestra') {
  // Preview only: writes the composed images locally (no Firebase writes).
  const team = loadTeam();
  writeFileSync(join(ASSETS, 'muestra-opciones.svg'), winnersSvg(team));
  writeFileSync(join(ASSETS, 'muestra-empate.svg'), winnersSvg(team.slice(1, 3)));
  // A winner slide where one person won two questions: 2 photos.
  const [a, b] = team;
  const sample = winnerSlide(0, STYLE, {
    perQuestion: [{ winners: [a], votes: 5 }, { winners: [b], votes: 4 }, { winners: [a], votes: 6 }],
    people: [a, b],
    url: 'muestra-ganador.svg',
  });
  writeFileSync(join(ASSETS, 'muestra-ganador.svg'), winnersSvg([a, b]));
  writeFileSync(join(ASSETS, 'muestra-ganador.json'), JSON.stringify(sample, null, 2));
  console.log('Escritas muestra-opciones.svg, muestra-empate.svg, muestra-ganador.svg y .json en scripts/premios/');
  process.exit(0);
}
if (!commands[command]) {
  console.log('Uso: node scripts/premios.mjs subir | ganadores [--watch] | importar <archivo> [--nombre <nombre>]');
  process.exit(1);
}
commands[command]()
  .then(() => command !== 'ganadores' && process.exit(0))
  .catch((e) => {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  });
