import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { onSnapshot } from 'firebase/firestore';
import { db } from '../firebase.js';
import { eventoRef } from '../data/evento.js';
import {
  blankSlides,
  createProyecto,
  deleteProyecto,
  duplicateProyecto,
  proyectoDe,
  renameProyecto,
  subscribeProyectosDe,
} from '../data/proyectos.js';
import { removeEditor, setAcceso, subscribeEditores } from '../data/roles.js';
import { DEFAULT_SLIDES, TITLE } from '../simposio.js';
import { useAdmin } from '../components/AdminGate.jsx';
import { plural } from '../letter.js';
import { formatDate } from '../local.js';

const BASES = [
  { id: 'blank', label: 'En blanco', slides: blankSlides },
  { id: 'simposio', label: 'Plantilla del simposio', slides: () => DEFAULT_SLIDES },
];

/** Admin home: every project (presentation + its own sessions), create / duplicate / rename / delete. */
export default function Proyectos() {
  const { user, rol, logout } = useAdmin();
  const superadmin = rol.superadmin;
  const navigate = useNavigate();
  const [proyectos, setProyectos] = useState(null);
  const [evento, setEvento] = useState(null);
  const [error, setError] = useState('');
  const [nombre, setNombre] = useState('');
  const [base, setBase] = useState('blank');

  useEffect(() => subscribeProyectosDe(db, rol, setProyectos, (e) => setError(e.message)), [rol]);
  useEffect(() => onSnapshot(eventoRef(db), (s) => setEvento(s.exists() ? s.data() : null), (e) => setError(e.message)), []);

  const run = (fn) =>
    Promise.resolve()
      .then(fn)
      .then(() => setError(''))
      .catch((e) => setError(e.message));

  const live = evento?.status === 'live';
  const onScreen = proyectoDe(evento);
  const liveProyecto = live ? proyectos?.find((p) => p.id === onScreen) : null;
  const liveVisible = live && (superadmin || liveProyecto);

  const create = (e) => {
    e.preventDefault();
    run(async () => {
      const slides = BASES.find((b) => b.id === base).slides();
      const pid = await createProyecto(db, { nombre, slides });
      setNombre('');
      navigate(`/admin/p/${pid}/editor`);
    });
  };

  return (
    <main className="page page--wide">
      <header className="toolbar">
        <strong>{TITLE}</strong>
        {liveVisible ? (
          <Link className="badge badge--live" to={`/admin/p/${onScreen}`}>
            En vivo · {liveProyecto?.nombre ?? onScreen} · {evento.sessionLabel} →
          </Link>
        ) : (
          <span className="badge">Sin sesión activa</span>
        )}
        <span className="spacer" />
        <span className="muted small">
          {user.email} · {superadmin ? 'superadministrador' : 'administrador'}
        </span>
        <button onClick={logout}>Salir</button>
      </header>
      {error && <p className="error">{error}</p>}

      {superadmin && (
      <section className="card">
        <h3>Nuevo proyecto</h3>
        <p className="muted">
          Cada proyecto tiene sus propias diapositivas, sesiones y resultados. El enlace y el QR para el público son
          siempre los mismos: muestran el proyecto que esté en vivo.
        </p>
        <form className="row" onSubmit={create}>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre (p. ej. Congreso 2027)" />
          <select value={base} onChange={(e) => setBase(e.target.value)} aria-label="Empezar desde">
            {BASES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
          <button className="primary" disabled={!nombre.trim()}>
            + Crear
          </button>
        </form>
      </section>
      )}

      <section className="card">
        <h3>{superadmin ? 'Proyectos' : 'Mis proyectos'}</h3>
        {!proyectos && <p className="muted">Cargando…</p>}
        <ul className="list">
          {proyectos?.map((p) => {
            const polls = (p.slides ?? []).filter((s) => s.type === 'poll').length;
            const isLive = live && p.id === onScreen;
            return (
              <li key={p.id}>
                {isLive && <span className="badge badge--live">En vivo</span>}
                {!live && p.id === onScreen && evento && <span className="badge">En la proyección</span>}
                <b>{p.nombre}</b>
                <span className="muted">
                  {plural(p.slides?.length ?? 0, 'diapositiva')} · {plural(polls, 'encuesta')}
                </span>
                <span className="muted small">Editado {formatDate(p.updatedAt)}</span>
                <span className="spacer" />
                <Link className="button primary" to={`/admin/p/${p.id}`}>
                  ▶ Presentar
                </Link>
                <Link className="button" to={`/admin/p/${p.id}/editor`}>
                  ✎ Editar
                </Link>
                {superadmin && (
                  <>
                <button onClick={() => run(() => duplicateProyecto(db, p.id))}>⧉ Duplicar</button>
                <button
                  onClick={() => {
                    const n = prompt('Nuevo nombre del proyecto', p.nombre);
                    if (n !== null) run(() => renameProyecto(db, p.id, n));
                  }}
                >
                  Renombrar
                </button>
                <button
                  className="danger"
                  disabled={isLive}
                  title={isLive ? 'Finaliza la sesión antes de eliminarlo' : ''}
                  onClick={() =>
                    confirm(
                      `¿Eliminar el proyecto «${p.nombre}»? Se borran sus diapositivas; los resultados de sus sesiones ` +
                        'se conservan. Si quieres guardarlo, usa «Duplicar» antes.',
                    ) && run(() => deleteProyecto(db, p.id, evento))
                  }
                >
                  Eliminar
                </button>
                  </>
                )}
              </li>
            );
          })}
          {proyectos && !proyectos.length && (
            <li className="muted">{superadmin ? 'Aún no hay proyectos.' : 'Aún no tienes proyectos asignados.'}</li>
          )}
        </ul>
      </section>

      {superadmin && proyectos && <Accesos proyectos={proyectos} run={run} />}
    </main>
  );
}

/** Superadmins choose which projects each project admin can open. */
function Accesos({ proyectos, run }) {
  const [editores, setEditores] = useState(null);
  useEffect(() => subscribeEditores(db, setEditores), []);
  if (!editores) return null;
  return (
    <section className="card">
      <h3>Accesos de administradores de proyecto</h3>
      <p className="muted">
        Cada administrador de proyecto solo ve, edita y presenta los proyectos marcados. Las cuentas se crean con{' '}
        <code>node scripts/usuarios.mjs</code>.
      </p>
      <ul className="list">
        {editores.map((e) => (
          <li key={e.uid}>
            <b>{e.email}</b>
            {proyectos.map((p) => (
              <label key={p.id} className="row">
                <input
                  type="checkbox"
                  checked={e.proyectos.includes(p.id)}
                  onChange={(ev) => run(() => setAcceso(db, e.uid, p.id, ev.target.checked))}
                />
                {p.nombre}
              </label>
            ))}
            <span className="spacer" />
            <button
              className="danger"
              onClick={() => confirm(`¿Quitar todos los accesos de ${e.email}?`) && run(() => removeEditor(db, e.uid))}
            >
              Quitar acceso
            </button>
          </li>
        ))}
        {!editores.length && <li className="muted">No hay administradores de proyecto.</li>}
      </ul>
    </section>
  );
}
