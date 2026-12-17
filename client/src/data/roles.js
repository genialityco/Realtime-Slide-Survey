// Who administers what. simposio_leucemias_2026/admins:
//   uids:     [uid, …]                                     superadmins: every project, create / delete, access
//   editores: { uid: { email, proyectos: [proyectoId] } }  project admins: only those projects (edit, present, results)
import { arrayRemove, arrayUnion, deleteField, doc, getDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { ROOT } from '../simposio.js';

export const adminsRef = (db) => doc(db, ROOT, 'admins');

/** Role of a signed-in user: { superadmin: true } | { superadmin: false, proyectos: [...] } | null (no access). */
export function rolDe(data, uid) {
  if (!data || !uid) return null;
  if ((data.uids ?? []).includes(uid)) return { superadmin: true, proyectos: null };
  const editor = data.editores?.[uid];
  return editor ? { superadmin: false, proyectos: editor.proyectos ?? [], email: editor.email ?? '' } : null;
}

export async function getRol(db, uid) {
  try {
    const snap = await getDoc(adminsRef(db));
    return rolDe(snap.exists() ? snap.data() : null, uid);
  } catch {
    return null;
  }
}

/** Whether `rol` may see, edit and present project `pid`. */
export const puede = (rol, pid) => !!rol && (rol.superadmin || (rol.proyectos ?? []).includes(pid));

/** Project admins (superadmins only): [{ uid, email, proyectos }]. */
export function subscribeEditores(db, onChange, onError = console.error) {
  return onSnapshot(
    adminsRef(db),
    (snap) =>
      onChange(
        Object.entries(snap.data()?.editores ?? {})
          .map(([uid, e]) => ({ uid, email: e.email ?? uid, proyectos: e.proyectos ?? [] }))
          .sort((a, b) => a.email.localeCompare(b.email)),
      ),
    onError,
  );
}

/** Gives or removes a project admin's access to one project. */
export const setAcceso = (db, uid, pid, allowed) =>
  updateDoc(adminsRef(db), { [`editores.${uid}.proyectos`]: allowed ? arrayUnion(pid) : arrayRemove(pid) });

/** Removes every project admin's access to a deleted project. */
export async function quitarProyecto(db, pid) {
  const editores = (await getDoc(adminsRef(db))).data()?.editores ?? {};
  const patch = {};
  for (const [uid, e] of Object.entries(editores)) {
    if ((e.proyectos ?? []).includes(pid)) patch[`editores.${uid}.proyectos`] = arrayRemove(pid);
  }
  if (Object.keys(patch).length) await updateDoc(adminsRef(db), patch);
}

export const removeEditor = (db, uid) => updateDoc(adminsRef(db), { [`editores.${uid}`]: deleteField() });
