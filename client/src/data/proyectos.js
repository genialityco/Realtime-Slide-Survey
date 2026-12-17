// Projects: each one is an independent presentation (slides, images) with its own sessions and results.
//   simposio_leucemias_2026/evento/proyectos/{proyectoId}  { nombre, slides, optionIds, imagenes, createdAt, updatedAt }
// Only one project is live at a time (the audience has a single URL / QR): `evento.proyectoId`.
// Before projects existed the slides lived in simposio_leucemias_2026/presentacion; that document becomes the
// project LEGACY_ID the first time an admin opens the app (ensureProyectos) and is left untouched.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_SLIDES, POLL_STYLE, ROOT } from '../simposio.js';
import { AppError, normalizeSlides, randomId } from './model.js';
import { quitarProyecto } from './roles.js';

/** Project of sessions and live state saved before projects existed. */
export const LEGACY_ID = 'principal';

export const proyectoRef = (db, pid) => doc(db, ROOT, 'evento', 'proyectos', pid);
const proyectosCol = (db) => collection(db, ROOT, 'evento', 'proyectos');
const legacyRef = (db) => doc(db, ROOT, 'presentacion');
const eventoRef = (db) => doc(db, ROOT, 'evento');
const sesionRef = (db, sid) => doc(db, ROOT, 'evento', 'sesiones', sid);

/** Project shown to the audience and the projector. */
export const proyectoDe = (evento) => evento?.proyectoId || LEGACY_ID;
/** Project of a saved session. */
export const proyectoDeSesion = (sesion) => sesion?.proyectoId || LEGACY_ID;

/** slideId → option ids (kept next to the slides so rules or tools can validate votes cheaply). */
export const optionIdsOf = (slides) => Object.fromEntries(slides.map((s) => [s.id, s.options.map((o) => o.id)]));

const fromSnap = (snap) =>
  snap.exists() && Array.isArray(snap.data().slides) && snap.data().slides.length
    ? { id: snap.id, nombre: snap.data().nombre ?? snap.id, slides: snap.data().slides, imagenes: snap.data().imagenes ?? [], saved: true }
    : { id: snap.id, nombre: '', slides: DEFAULT_SLIDES, imagenes: [], saved: false };

export async function getProyecto(db, pid) {
  return fromSnap(await getDoc(proyectoRef(db, pid)));
}

/** Live slides of one project (built-in slides until it exists). */
export function subscribeProyecto(db, pid, onChange, onError = console.error) {
  return onSnapshot(proyectoRef(db, pid), (snap) => onChange(fromSnap(snap)), onError);
}

/** All projects (admins only), newest first: [{ id, nombre, slides, imagenes, createdAt, updatedAt }]. */
export function subscribeProyectos(db, onChange, onError = console.error) {
  return onSnapshot(
    proyectosCol(db),
    (snap) =>
      onChange(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)),
      ),
    onError,
  );
}

/**
 * Projects `rol` can open: every project for superadmins, otherwise one listener per assigned project
 * (project admins cannot list the collection).
 */
export function subscribeProyectosDe(db, rol, onChange, onError = console.error) {
  if (rol?.superadmin) return subscribeProyectos(db, onChange, onError);
  const ids = rol?.proyectos ?? [];
  const byId = {};
  const emit = () => {
    if (ids.every((id) => id in byId)) onChange(ids.map((id) => byId[id]).filter(Boolean));
  };
  emit();
  const unsubs = ids.map((id) =>
    onSnapshot(
      proyectoRef(db, id),
      (snap) => {
        byId[id] = snap.exists() ? { id, ...snap.data() } : null;
        emit();
      },
      onError,
    ),
  );
  return () => unsubs.forEach((u) => u());
}

/**
 * Saves a project's slides. While a session of this project is live its snapshot is updated too, so the
 * saved results of every session always show the questions as they were asked.
 */
export async function saveProyecto(db, pid, slides, { imagenes, evento } = {}) {
  const clean = normalizeSlides(slides);
  const batch = writeBatch(db);
  const data = { slides: clean, optionIds: optionIdsOf(clean), updatedAt: serverTimestamp() };
  if (imagenes) data.imagenes = imagenes;
  batch.set(proyectoRef(db, pid), data, { merge: true });
  if (evento?.status === 'live' && evento.sessionId && proyectoDe(evento) === pid) {
    batch.update(sesionRef(db, evento.sessionId), { slides: clean });
  }
  await batch.commit();
  return clean;
}

const cleanName = (nombre) => {
  const n = String(nombre ?? '').trim().replace(/\s+/g, ' ');
  if (!n) throw new AppError('Escribe un nombre para el proyecto.');
  if (n.length > 80) throw new AppError('El nombre del proyecto es demasiado largo (máximo 80 caracteres).');
  return n;
};

/** A blank project: a cover and one poll. */
export const blankSlides = () => [
  { id: 'portada', type: 'content', title: '', body: '', question: 'Título de la presentación', options: [], style: POLL_STYLE, image: null },
  {
    id: randomId(10),
    type: 'poll',
    title: '',
    body: '',
    question: 'Nueva pregunta',
    options: [
      { id: 'A', text: 'Opción 1' },
      { id: 'B', text: 'Opción 2' },
    ],
    style: POLL_STYLE,
    image: null,
  },
];

/** Creates a project; `slides` default to a blank presentation. Returns its id. */
export async function createProyecto(db, { nombre, slides, imagenes = [], id } = {}) {
  const clean = normalizeSlides(slides ?? blankSlides());
  const pid = id ?? `${new Date().toISOString().slice(0, 10)}-${randomId(6)}`;
  await setDoc(proyectoRef(db, pid), {
    nombre: cleanName(nombre),
    slides: clean,
    optionIds: optionIdsOf(clean),
    imagenes,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return pid;
}

/** Copies a project's slides and images into a new one (sessions and results are not copied). */
export async function duplicateProyecto(db, pid, nombre) {
  const p = await getProyecto(db, pid);
  if (!p.saved) throw new AppError('El proyecto no existe.');
  return createProyecto(db, { nombre: nombre ?? `${p.nombre} (copia)`, slides: p.slides, imagenes: p.imagenes });
}

export const renameProyecto = (db, pid, nombre) =>
  updateDoc(proyectoRef(db, pid), { nombre: cleanName(nombre), updatedAt: serverTimestamp() });

/**
 * Deletes a project's slides. Its sessions keep their results (each one stores a copy of the slides),
 * so reports and CSVs still work. The live project cannot be deleted.
 */
export async function deleteProyecto(db, pid, evento) {
  if (evento?.status === 'live' && proyectoDe(evento) === pid) {
    throw new AppError('Este proyecto está en vivo: finaliza la sesión antes de eliminarlo.');
  }
  await deleteDoc(proyectoRef(db, pid));
  await quitarProyecto(db, pid);
  if (proyectoDe(evento) === pid && evento) await updateDoc(eventoRef(db), { proyectoId: null });
}

/**
 * First admin visit after projects were introduced (or on a new database): turns the old single
 * presentation (or the built-in slides) into the first project. Nothing is deleted.
 */
export async function ensureProyectos(db) {
  if (!(await getDocs(proyectosCol(db))).empty) return;
  const legacy = await getDoc(legacyRef(db));
  const data = legacy.exists() && legacy.data().slides?.length ? legacy.data() : null;
  await createProyecto(db, {
    id: LEGACY_ID,
    nombre: data ? 'Presentación principal' : 'Simposio de Leucemias',
    slides: data?.slides ?? DEFAULT_SLIDES,
    imagenes: data?.imagenes ?? [],
  });
}

/** The project that is (or will be) on the projector, before starting a session: shows its cover. */
export async function selectProyecto(db, pid, evento) {
  if (evento?.status === 'live') throw new AppError('Hay una sesión en vivo: finalízala para cambiar de proyecto.');
  const p = await getProyecto(db, pid);
  if (!p.saved) throw new AppError('El proyecto no existe.');
  await setDoc(eventoRef(db), { proyectoId: pid, slideId: p.slides[0].id, updatedAt: serverTimestamp() }, { merge: true });
}
