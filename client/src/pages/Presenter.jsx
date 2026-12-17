import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../firebase.js';
import {
  endSession,
  goToSlide,
  hideAll,
  listSessions,
  sessionReport,
  setResultsVisible,
  qrModeOf,
  setQrMode,
  startSession,
} from '../data/evento.js';
import { attendeesCsv, downloadText, resultsCsv } from '../data/export.js';
import { proyectoDe, selectProyecto, subscribeProyecto } from '../data/proyectos.js';
import SlideView from '../components/SlideView.jsx';
import QrCode from '../components/QrCode.jsx';
import { SinAcceso, useAdmin } from '../components/AdminGate.jsx';
import { plural } from '../letter.js';
import { stripRich } from '../rich-text.js';
import { formatDate, joinUrl } from '../local.js';
import { currentSlide, useEvento, usePublishResults, useSlideKeys } from '../useAdminSession.js';

/** Control panel of one project: start a session, drive it live, its saved sessions and results. */
export default function Presenter() {
  const { proyectoId } = useParams();
  const { user, rol, puede, logout } = useAdmin();
  const { state, error, run } = useEvento();
  const [proyecto, setProyecto] = useState(null);
  useEffect(() => subscribeProyecto(db, proyectoId, setProyecto), [proyectoId]);

  // The live session (and the projector) may belong to another project: only drive it from its own panel.
  const here = state && proyectoDe(state.evento) === proyectoId && puede(proyectoId);
  usePublishResults(here ? state : null, run);
  useSlideKeys(here ? state : null, run);

  if (!puede(proyectoId)) return <SinAcceso />;
  if (!state || !proyecto) return <main className="page">{error || 'Conectando…'}</main>;
  if (!proyecto.saved) {
    return (
      <main className="page page--narrow">
        <p>Este proyecto no existe o fue eliminado.</p>
        <Link to="/admin">← Proyectos</Link>
      </main>
    );
  }

  const { evento, voterCount } = state;
  const live = evento.status === 'live';
  const liveHere = live && here;
  const url = joinUrl();

  return (
    <main className="page page--wide">
      <header className="toolbar">
        <Link to="/admin">← Proyectos</Link>
        <strong>{proyecto.nombre}</strong>
        {liveHere ? (
          <span className="badge badge--live">En vivo · {evento.sessionLabel}</span>
        ) : (
          <span className="badge">Sin sesión activa</span>
        )}
        <span className="spacer" />
        {liveHere && (
          <span className="stat">
            <b>{voterCount}</b> participantes
          </span>
        )}
        <Link className="button" to={`/admin/p/${proyectoId}/editor`}>
          ✎ Editar diapositivas
        </Link>
        <button onClick={() => window.open('/proyeccion', 'proyeccion')}>🖥 Abrir proyección</button>
        <span className="muted small">{user.email}</span>
        <button onClick={logout}>Salir</button>
      </header>
      {error && <p className="error">{error}</p>}

      {liveHere ? (
        <LiveControls state={state} run={run} url={url} />
      ) : (
        <StartSession
          evento={evento}
          proyectoId={proyectoId}
          onScreen={here}
          liveName={live ? state.proyecto?.nombre : null}
          canEndOther={puede(proyectoDe(evento))}
          run={run}
        />
      )}

      <Sessions proyectoId={proyectoId} superadmin={rol.superadmin} refreshKey={`${evento.sessionId}:${evento.status}`} />
    </main>
  );
}

function StartSession({ evento, proyectoId, onScreen, liveName, canEndOther, run }) {
  const [label, setLabel] = useState('');
  const liveElsewhere = evento.status === 'live';
  return (
    <section className="card">
      <h3>Iniciar sesión</h3>
      <p className="muted">
        Cada sesión guarda sus votos por separado (p. ej. «Ensayo», «Día 1»). La encuesta es anónima: un voto por
        celular y pregunta.
      </p>
      {liveElsewhere && !canEndOther && (
        <p className="warn">
          Hay una sesión en vivo de otro proyecto ({evento.sessionLabel}). Podrás iniciar la tuya cuando la finalicen.
        </p>
      )}
      {liveElsewhere && canEndOther && (
        <p className="warn">
          Hay una sesión en vivo de otro proyecto (<Link to={`/admin/p/${proyectoDe(evento)}`}>{liveName ?? 'ver'}</Link> ·{' '}
          {evento.sessionLabel}). Al iniciar aquí, esa sesión se finaliza y el público pasa a este proyecto.
        </p>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (liveElsewhere && !confirm('¿Finalizar la sesión del otro proyecto e iniciar esta?')) return;
          run(() => startSession(db, proyectoId, label || 'Sesión', evento));
        }}
      >
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nombre de la sesión (p. ej. Día 1)" />
        <button className="primary" disabled={liveElsewhere && !canEndOther}>
          ▶ Iniciar
        </button>
        <span className="spacer" />
        {!liveElsewhere && !onScreen && (
          <button
            type="button"
            title="Muestra la portada de este proyecto en la proyección y en los celulares antes de iniciar"
            onClick={() => run(() => selectProyecto(db, proyectoId, evento))}
          >
            🖥 Poner en la proyección
          </button>
        )}
        {!liveElsewhere && onScreen && <span className="muted small">La proyección muestra este proyecto.</span>}
      </form>
    </section>
  );
}

function LiveControls({ state, run, url }) {
  const { evento } = state;
  const { index, slide, poll } = currentSlide(state);
  const qrMode = qrModeOf(evento);
  const { slides } = state;
  const go = (i) => slides[i] && run(() => goToSlide(db, evento, slides[i].id));

  return (
    <div className="presenter">
      <section>
        <p className="muted small">
          Vista privada: aquí el recuento siempre está visible. Proyección y celulares lo ven solo con «Mostrar
          resultados». Puedes avanzar con las flechas o un puntero de presentación (aquí o en la ventana de proyección).
        </p>
        <SlideView slide={slide} results={poll} hideBody footer={poll && <b>{plural(poll.total, 'respuesta')}</b>} />

        <div className="row controls">
          <button disabled={index <= 0} onClick={() => go(index - 1)}>
            ← Anterior
          </button>
          <span>
            {index + 1} / {slides.length}
          </span>
          <button disabled={index >= slides.length - 1} onClick={() => go(index + 1)}>
            Siguiente →
          </button>
          <span className="spacer" />
          {poll && (
            <button
              className={evento.resultsVisible ? '' : 'primary'}
              onClick={() => run(() => setResultsVisible(db, evento, !evento.resultsVisible, evento.resultsVisible ? null : poll))}
            >
              {evento.resultsVisible ? 'Ocultar resultados' : 'Mostrar resultados'}
            </button>
          )}
          <div className="segmented" role="group" aria-label="QR en la proyección">
            {[
              ['large', 'QR grande'],
              ['small', 'QR pequeño'],
              ['hidden', 'Sin QR'],
            ].map(([mode, label]) => (
              <button
                key={mode}
                className={qrMode === mode ? 'is-active' : ''}
                aria-pressed={qrMode === mode}
                onClick={() => run(() => setQrMode(db, mode))}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            disabled={qrMode === 'hidden' && !evento.resultsVisible}
            title="Quita el QR y los resultados de la proyección: queda solo la diapositiva"
            onClick={() => run(() => hideAll(db, evento))}
          >
            Ocultar todo
          </button>
        </div>
      </section>

      <aside className="slide-list">
        <div className="card join-box">
          <QrCode value={url} size={180} />
          <a href={url} target="_blank" rel="noreferrer" className="small">
            {url}
          </a>
          {/^https?:\/\/(localhost|127\.)/.test(url) && (
            <p className="warn small">Este enlace usa «localhost»: en el evento usa la URL publicada.</p>
          )}
        </div>
        {slides.map((s, i) => {
          const p = state.polls.find((x) => x.slideId === s.id);
          return (
            <button key={s.id} className={`slide-thumb ${s.id === slide.id ? 'is-selected' : ''}`} onClick={() => go(i)}>
              <span className="slide-thumb__index">{i + 1}</span>
              <div className="slide-thumb__body">
                <span className="tag">{s.type === 'poll' ? 'Encuesta' : 'Contenido'}</span>
                {p?.resultsVisible && <span className="tag tag--copy">Resultados visibles</span>}
                <div className="slide-thumb__title">{stripRich(s.title || s.question) || '(solo imagen)'}</div>
                {p && <small className="muted">{plural(p.total, 'voto')}</small>}
              </div>
            </button>
          );
        })}
        <button
          className="danger"
          onClick={() =>
            confirm('¿Finalizar la sesión? Los resultados quedarán guardados.') && run(() => endSession(db, evento))
          }
        >
          Finalizar sesión
        </button>
      </aside>
    </div>
  );
}

function Sessions({ proyectoId, superadmin, refreshKey }) {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listSessions(db, proyectoId, { superadmin }).then(setSessions).catch((e) => setError(e.message));
  }, [proyectoId, refreshKey]);

  const exportCsv = async (s, kind) => {
    try {
      const report = await sessionReport(db, s.id);
      const name = `${kind}-${s.label.replace(/\W+/g, '-')}-${s.id}.csv`;
      downloadText(name, kind === 'resultados' ? resultsCsv(report) : attendeesCsv(report));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <section className="card">
      <h3>Sesiones y resultados guardados</h3>
      {error && <p className="error">{error}</p>}
      <ul className="list">
        {sessions?.map((s) => (
          <li key={s.id}>
            <span className={`badge badge--${s.status}`}>{s.status === 'live' ? 'En vivo' : 'Finalizada'}</span>
            <b>{s.label}</b>
            <span className="muted">{formatDate(s.startedAt)}</span>
            <span className="muted">{plural(s.votes, 'voto')}</span>
            <span className="spacer" />
            <Link to={`/admin/sesiones/${s.id}`}>Ver resultados</Link>
            <button onClick={() => exportCsv(s, 'resultados')}>⬇ Resultados</button>
            <button onClick={() => exportCsv(s, 'asistentes')}>⬇ Asistentes y respuestas</button>
          </li>
        ))}
        {sessions && !sessions.length && <li className="muted">Aún no hay sesiones.</li>}
      </ul>
    </section>
  );
}
