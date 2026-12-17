import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, db } from '../firebase.js';
import { ensureProyectos } from '../data/proyectos.js';
import { getRol, puede } from '../data/roles.js';

const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

/** Requires a Firebase Auth user listed in simposio_leucemias_2026/admins before rendering admin pages. */
export default function AdminGate({ children }) {
  const [status, setStatus] = useState('checking'); // checking | ok | login | forbidden
  const [user, setUser] = useState(null);
  const [rol, setRol] = useState(null);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        setUser(u);
        if (!u || u.isAnonymous) return setStatus('login');
        const r = await getRol(db, u.uid);
        setRol(r);
        if (!r) return setStatus('forbidden');
        // First visit after projects were introduced: the existing presentation becomes the first project.
        if (r.superadmin) await ensureProyectos(db).catch(console.error);
        setStatus('ok');
      }),
    [],
  );

  if (status === 'checking') return <main className="page">Cargando…</main>;
  if (status === 'ok') {
    const value = { user, rol, puede: (pid) => puede(rol, pid), logout: () => signOut(auth) };
    return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
  }
  if (status === 'forbidden') {
    return (
      <main className="page page--narrow">
        <h2>Sin permisos de administrador</h2>
        <p>
          La cuenta <b>{user?.email}</b> no es administradora de la plataforma (UID: <code>{user?.uid}</code>).
        </p>
        <button onClick={() => signOut(auth)}>Cerrar sesión</button>
      </main>
    );
  }
  return <Login />;
}

/** Shown on a project page the signed-in admin has no access to. */
export function SinAcceso() {
  return (
    <main className="page page--narrow">
      <h2>Sin acceso a este proyecto</h2>
      <p className="muted">Pide a un superadministrador que te lo asigne.</p>
      <a href="/admin">← Mis proyectos</a>
    </main>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setError('Correo o contraseña incorrectos');
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="page page--narrow">
      <h2>Administración</h2>
      <form className="card form" onSubmit={submit}>
        <label>
          Correo
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={!email || !password || sending}>
          Entrar
        </button>
      </form>
    </main>
  );
}
