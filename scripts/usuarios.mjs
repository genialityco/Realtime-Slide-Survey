// Admin accounts on the published app (Firebase Auth email/password + simposio_leucemias_2026/admins).
// Uses the public web config (client/.env.production.local).
//
//   node scripts/usuarios.mjs crear <correo> <contraseña> --super                     superadmin: todos los proyectos
//   node scripts/usuarios.mjs crear <correo> <contraseña> --proyectos id1,id2         admin de esos proyectos
//   node scripts/usuarios.mjs listar
//
// If the account already exists, the password must be its current one (it is used to sign in and get its uid).
// Project access can also be changed later from /admin (superadmins, «Accesos»).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { arrayUnion, deleteField, doc, getDoc, getFirestore, setDoc, updateDoc } from 'firebase/firestore';

const ROOT = 'simposio_leucemias_2026';
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : null);

const env = Object.fromEntries(
  readFileSync(join(HERE, '..', 'client', '.env.production.local'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^VITE_\w+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
const auth = getAuth(app);
const db = getFirestore(app);
const adminsRef = doc(db, ROOT, 'admins');

async function uidOf(email, password) {
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email, password);
    console.log(`Cuenta creada: ${email}`);
    return user.uid;
  } catch (err) {
    if (err.code !== 'auth/email-already-in-use') throw err;
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    console.log(`La cuenta ya existía: ${email}`);
    return user.uid;
  }
}

async function crear() {
  const [, email, password] = args;
  if (!email || !password) throw new Error('Uso: crear <correo> <contraseña> (--super | --proyectos id1,id2)');
  const proyectos = option('proyectos')?.split(',').map((p) => p.trim()).filter(Boolean);
  if (!flag('super') && !proyectos?.length) throw new Error('Indica --super o --proyectos id1,id2');
  for (const pid of proyectos ?? []) {
    if (!(await getDoc(doc(db, ROOT, 'evento', 'proyectos', pid))).exists()) throw new Error(`No existe el proyecto «${pid}»`);
  }
  const uid = await uidOf(email.trim().toLowerCase(), password);
  if (!(await getDoc(adminsRef)).exists()) await setDoc(adminsRef, { uids: [] });
  if (flag('super')) {
    await updateDoc(adminsRef, { uids: arrayUnion(uid), [`editores.${uid}`]: deleteField() });
    console.log(`${email} es superadministrador (uid ${uid}).`);
  } else {
    await updateDoc(adminsRef, { [`editores.${uid}`]: { email, proyectos } });
    console.log(`${email} administra: ${proyectos.join(', ')} (uid ${uid}).`);
  }
}

async function listar() {
  const data = (await getDoc(adminsRef)).data() ?? {};
  console.log('Superadministradores (uid):', (data.uids ?? []).join(', ') || '—');
  for (const [uid, e] of Object.entries(data.editores ?? {})) console.log(`Admin de proyecto: ${e.email} (${uid}) → ${e.proyectos.join(', ')}`);
}

const commands = { crear, listar };
if (!commands[args[0]]) {
  console.log('Uso: node scripts/usuarios.mjs crear <correo> <contraseña> (--super | --proyectos id1,id2) | listar');
  process.exit(1);
}
commands[args[0]]()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(`Error: ${e.code ?? ''} ${e.message}`);
    process.exit(1);
  });
