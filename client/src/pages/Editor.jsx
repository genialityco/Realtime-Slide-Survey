import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SinAcceso, useAdmin } from '../components/AdminGate.jsx';
import { onSnapshot } from 'firebase/firestore';
import { db } from '../firebase.js';
import { eventoRef } from '../data/evento.js';
import { proyectoDe, saveProyecto, subscribeProyecto } from '../data/proyectos.js';
import { uploadImage } from '../data/imagenes.js';
import { MAX_OPTIONS, MIN_OPTIONS, normalizeSlides, randomId, validImageUrl } from '../data/model.js';
import { BACKGROUNDS, CHART_TYPES, IMAGE_POSITIONS, POLL_STYLE, TEXT_ALIGNS } from '../simposio.js';
import SlideView from '../components/SlideView.jsx';
import TextToolbar, { FloatingBar } from '../components/TextToolbar.jsx';
import { letter } from '../letter.js';
import { FORMATS, stripRich, toggleFormat } from '../rich-text.js';

const SAMPLE_VOTES = [14, 9, 5, 3, 2, 2, 1, 1, 1, 1];
const sampleResults = (slide) => {
  const options = slide.options.map((o, i) => ({ ...o, votes: SAMPLE_VOTES[i] ?? 1 }));
  return { total: options.reduce((n, o) => n + o.votes, 0), options };
};

const newSlide = (type, style) => ({
  id: randomId(10),
  type,
  title: '',
  body: '',
  question: type === 'poll' ? 'Nueva pregunta' : 'Nuevo título',
  options: type === 'poll' ? [{ id: randomId(6), text: 'Opción 1' }, { id: randomId(6), text: 'Opción 2' }] : [],
  style: { ...POLL_STYLE, ...style },
  image: null,
});

export default function Editor() {
  const { proyectoId } = useParams();
  const { puede } = useAdmin();
  const [saved, setSaved] = useState(null); // { slides, imagenes } as stored
  const [slides, setSlides] = useState(null);
  const [imagenes, setImagenes] = useState([]);
  const [selected, setSelected] = useState(0);
  const [preview, setPreview] = useState('stage'); // stage | mobile | results
  const [evento, setEvento] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const loaded = useRef(false);
  const previewRef = useRef(null);
  // Text box being edited on the canvas: 'title' | 'body' | 'question' | 'option:<i>' | null.
  const [editing, setEditing] = useState(null);
  useEffect(() => setEditing(null), [selected, preview]);
  useEffect(() => {
    const away = (e) => !e.target.closest?.('.editable, .float-toolbar') && setEditing(null);
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  useEffect(
    () =>
      subscribeProyecto(
        db,
        proyectoId,
        (p) => {
          setSaved(p);
          if (!loaded.current) {
            loaded.current = true;
            setSlides(p.slides);
            setImagenes(p.imagenes);
          }
        },
        (e) => setError(e.message),
      ),
    [proyectoId],
  );
  useEffect(() => onSnapshot(eventoRef(db), (s) => setEvento(s.exists() ? s.data() : null)), []);

  const dirty = useMemo(
    () => saved && slides && JSON.stringify({ slides, imagenes }) !== JSON.stringify({ slides: saved.slides, imagenes: saved.imagenes }),
    [saved, slides, imagenes],
  );

  useEffect(() => {
    const warn = (e) => dirty && (e.preventDefault(), (e.returnValue = ''));
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!puede(proyectoId)) return <SinAcceso />;
  if (!slides) return <main className="page">{error || 'Cargando…'}</main>;
  if (!saved.saved) {
    return (
      <main className="page page--narrow">
        <p>Este proyecto no existe o fue eliminado.</p>
        <Link to="/admin">← Proyectos</Link>
      </main>
    );
  }

  const index = Math.min(selected, slides.length - 1);
  const slide = slides[index];
  const live = evento?.status === 'live' && proyectoDe(evento) === proyectoId;

  const updateSlideWith = (fn) => setSlides((all) => all.map((s, i) => (i === index ? fn(s) : s)));
  const updateSlide = (patch) => updateSlideWith((s) => ({ ...s, ...patch }));
  const updateStyle = (patch) => updateSlide({ style: { ...slide.style, ...patch } });

  // ── In-place editing on the canvas ──
  const setOptionText = (i, text) =>
    updateSlideWith((s) => ({ ...s, options: s.options.map((o, j) => (j === i ? { ...o, text } : o)) }));
  const optionIndex = (field) => (field?.startsWith('option:') ? Number(field.slice(7)) : -1);
  const changeText = (field, value) =>
    optionIndex(field) >= 0 ? setOptionText(optionIndex(field), value) : updateSlideWith((s) => ({ ...s, [field]: value }));
  const formatText = (marker) => {
    const el = previewRef.current?.querySelector('.inline-edit');
    if (!el || !editing) return;
    const next = toggleFormat(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, marker);
    changeText(editing, next.value);
    requestAnimationFrame(() => {
      const t = previewRef.current?.querySelector('.inline-edit');
      t?.focus();
      t?.setSelectionRange(next.start, next.end);
    });
  };
  const textBox = optionIndex(editing) >= 0 ? 'options' : editing;
  // Embedded images (local emulators, no Storage) are not repeated in the gallery: documents are limited to 1 MB.
  const addToGallery = (img) =>
    !img.url.startsWith('data:') && setImagenes((list) => (list.some((x) => x.url === img.url) ? list : [...list, img]));
  const setOptionImage = (i, image) =>
    updateSlideWith((s) => ({ ...s, options: s.options.map((o, j) => (j === i ? { ...o, image } : o)) }));
  const setPicture = (patch) => updateSlideWith((s) => ({ ...s, image: patch && { ...s.image, ...patch } }));
  const addPicture = (img) => {
    addToGallery(img);
    updateSlideWith((s) => ({ ...s, image: { url: img.url, position: 'right', size: 35 } }));
    requestAnimationFrame(() => setEditing('picture'));
  };
  const editingOption = optionIndex(editing) >= 0 ? slide.options[optionIndex(editing)] : null;
  const setTextStyle = (box, patch) =>
    updateSlideWith((s) => {
      const texts = { ...(s.style.texts ?? {}) };
      if (patch) texts[box] = { ...texts[box], ...patch };
      else delete texts[box];
      const { texts: _old, ...style } = s.style;
      return { ...s, style: Object.keys(texts).length ? { ...style, texts } : style };
    });
  const canvasEditor =
    preview === 'stage' ? { selected: editing, select: setEditing, change: changeText, format: formatText } : null;
  const anchor = editing ? previewRef.current?.querySelector(`[data-field="${editing}"]`) : null;
  const move = (from, to) => {
    if (to < 0 || to >= slides.length) return;
    const next = [...slides];
    next.splice(to, 0, next.splice(from, 1)[0]);
    setSlides(next);
    setSelected(to);
  };
  const insert = (s, at = index + 1) => {
    const next = [...slides];
    next.splice(at, 0, s);
    setSlides(next);
    setSelected(at);
  };
  const duplicate = () =>
    insert({
      ...structuredClone(slide),
      id: randomId(10),
      options: slide.options.map((o) => ({ ...o, id: randomId(6) })),
    });
  const remove = () => {
    if (slides.length === 1) return setError('La presentación necesita al menos una diapositiva.');
    if (!confirm(`¿Eliminar la diapositiva ${index + 1}? Los resultados ya guardados de sesiones anteriores no se pierden.`)) return;
    setSlides(slides.filter((_, i) => i !== index));
    setSelected(Math.max(0, index - 1));
  };

  async function save() {
    setError('');
    setStatus('Guardando…');
    try {
      normalizeSlides(slides); // validate before writing
      const clean = await saveProyecto(db, proyectoId, slides, { imagenes, evento });
      setSlides(clean);
      setStatus('Guardado ✓');
      setTimeout(() => setStatus(''), 2500);
    } catch (e) {
      setStatus('');
      setError(e.message);
    }
  }

  return (
    <main className="page page--wide editor-page">
      <header className="toolbar editor-toolbar">
        <Link to={`/admin/p/${proyectoId}`}>← Panel</Link>
        <strong>Editor · {saved.nombre}</strong>
        {live && <span className="badge badge--live">Sesión en vivo: los cambios se ven al guardar</span>}
        <span className="spacer" />
        <span className={dirty ? 'warn small' : 'muted small'}>{status || (dirty ? 'Cambios sin guardar' : 'Sin cambios')}</span>
        <button
          disabled={!dirty}
          onClick={() => {
            setSlides(saved.slides);
            setImagenes(saved.imagenes);
          }}
        >
          Descartar
        </button>
        <button className="primary" disabled={!dirty} onClick={save}>
          Guardar
        </button>
      </header>
      {error && <p className="error">{error}</p>}

      <div className="editor">
        <aside className="slide-list">
          {slides.map((s, i) => (
            <div key={s.id} className={`slide-thumb ${i === index ? 'is-selected' : ''}`} onClick={() => setSelected(i)}>
              <span className="slide-thumb__index">{i + 1}</span>
              <div className="slide-thumb__body">
                <span className="tag">{s.type === 'poll' ? `Encuesta · ${s.options.length} opciones` : 'Contenido'}</span>
                <div className="slide-thumb__title">{stripRich(s.title || s.question) || '(solo imagen)'}</div>
              </div>
              <div className="slide-thumb__actions" onClick={(e) => e.stopPropagation()}>
                <button title="Subir" disabled={i === 0} onClick={() => move(i, i - 1)}>
                  ↑
                </button>
                <button title="Bajar" disabled={i === slides.length - 1} onClick={() => move(i, i + 1)}>
                  ↓
                </button>
              </div>
            </div>
          ))}
          <div className="row">
            <button onClick={() => insert(newSlide('poll', slide.style), slides.length)}>+ Encuesta</button>
            <button onClick={() => insert(newSlide('content', slide.style), slides.length)}>+ Contenido</button>
          </div>
        </aside>

        <section className="editor-main">
          <div className="row editor-tabs">
            {[
              ['stage', 'Proyección'],
              ['mobile', 'Celular'],
              ['results', 'Resultados (ejemplo)'],
            ].map(([id, label]) => (
              <button key={id} className={preview === id ? 'primary' : ''} onClick={() => setPreview(id)}>
                {label}
              </button>
            ))}
            <span className="spacer" />
            <span className="muted small">
              Diapositiva {index + 1} de {slides.length}
            </span>
            <button onClick={duplicate}>⧉ Duplicar</button>
            <button className="danger" onClick={remove}>
              Eliminar
            </button>
          </div>

          {preview === 'stage' && (
            <div className="row canvas-hint">
              <span className="muted small">
                Haz clic en un texto o una imagen de la diapositiva para editarlo ahí mismo: la barra que aparece cambia
                formato, color, tamaño y fotos.
              </span>
              <span className="spacer" />
              {!slide.image && <UploadButton label="🖼 Agregar imagen" onUploaded={addPicture} setError={setError} />}
            </div>
          )}
          <div className={`editor-preview editor-preview--${preview}`} ref={previewRef}>
            {preview === 'mobile' ? (
              <div className="phone-frame">
                <SlideView variant="mobile" slide={slide} />
              </div>
            ) : (
              <SlideView
                slide={slide}
                results={preview === 'results' && slide.type === 'poll' ? sampleResults(slide) : null}
                editor={canvasEditor}
              />
            )}
          </div>

          {canvasEditor && editing && (
            <TextToolbar
              key={editing}
              anchor={anchor}
              box={textBox}
              label={optionIndex(editing) >= 0 ? `Opción ${letter(optionIndex(editing))} · estilo de todas` : undefined}
              value={slide.style.texts?.[textBox]}
              defaultColor={textBox === 'title' ? slide.style.accent : slide.style.textColor}
              onFormat={formatText}
              onStyle={(patch) => setTextStyle(textBox, patch)}
              onReset={() => setTextStyle(textBox, null)}
              extra={
                editingOption && (
                  <>
                    <UploadButton
                      label={editingOption.image ? '🖼 Cambiar foto' : '🖼 Foto'}
                      maxSide={640}
                      onUploaded={(img) => (addToGallery(img), setOptionImage(optionIndex(editing), img.url))}
                      setError={setError}
                    />
                    {imagenes.length > 0 && (
                      <select
                        value=""
                        title="Usar una imagen ya subida"
                        onChange={(e) => e.target.value && setOptionImage(optionIndex(editing), e.target.value)}
                      >
                        <option value="">Galería…</option>
                        {imagenes.map((img) => (
                          <option key={img.url} value={img.url}>
                            {img.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {editingOption.image && (
                      <button title="Quitar la foto de esta opción" onClick={() => setOptionImage(optionIndex(editing), null)}>
                        Quitar foto
                      </button>
                    )}
                  </>
                )
              }
              onDelete={
                optionIndex(editing) >= 0 && slide.options.length > MIN_OPTIONS
                  ? () => {
                      const i = optionIndex(editing);
                      setEditing(null);
                      updateSlideWith((s) => ({ ...s, options: s.options.filter((_, j) => j !== i) }));
                    }
                  : undefined
              }
            />
          )}

          {canvasEditor && editing === 'picture' && slide.image && (
            <FloatingBar anchor={anchor}>
              <span className="float-toolbar__label">Imagen</span>
              {IMAGE_POSITIONS.map((p) => (
                <button
                  key={p.id}
                  className={slide.image.position === p.id ? 'primary' : ''}
                  onClick={() => setPicture({ position: p.id })}
                >
                  {p.label}
                </button>
              ))}
              <span className="float-toolbar__sep" />
              <button title="Más pequeña" disabled={slide.image.size <= 15} onClick={() => setPicture({ size: Math.max(15, slide.image.size - 5) })}>
                −
              </button>
              <span className="float-toolbar__size">{slide.image.size}%</span>
              <button title="Más grande" disabled={slide.image.size >= 60} onClick={() => setPicture({ size: Math.min(60, slide.image.size + 5) })}>
                +
              </button>
              <span className="float-toolbar__sep" />
              <UploadButton
                label="Cambiar…"
                onUploaded={(img) => (addToGallery(img), setPicture({ url: img.url }))}
                setError={setError}
              />
              <button className="danger" onClick={() => (setEditing(null), setPicture(null))}>
                Quitar
              </button>
            </FloatingBar>
          )}

          <SlideForm
            key={slide.id}
            updateSlideWith={updateSlideWith}
            slide={slide}
            imagenes={imagenes}
            setImagenes={setImagenes}
            updateSlide={updateSlide}
            updateStyle={updateStyle}
            applyDesignToAll={() =>
              confirm('¿Aplicar el fondo, colores y tamaño de texto de esta diapositiva a todas las demás?') &&
              setSlides(
                slides.map((s) => ({
                  ...s,
                  style: { ...slide.style, chartType: s.style.chartType },
                })),
              )
            }
            setError={setError}
          />
        </section>
      </div>
    </main>
  );
}

function SlideForm({ slide, imagenes, setImagenes, updateSlide, updateSlideWith, updateStyle, applyDesignToAll, setError }) {
  const style = slide.style;
  const isPoll = slide.type === 'poll';
  const setOption = (i, text) =>
    updateSlideWith((s) => ({ ...s, options: s.options.map((o, j) => (j === i ? { ...o, text } : o)) }));
  const setField = (field) => (value) => updateSlideWith((s) => ({ ...s, [field]: value }));

  // Bold / italic / highlight act on the text field that last had the focus (and its selection).
  const active = useRef(null);
  const track = (set) => ({ onFocus: (e) => (active.current = { el: e.currentTarget, set }) });
  const applyFormat = (marker) => {
    const field = active.current;
    if (!field) return setError('Haz clic en un texto y selecciona la parte que quieres formatear.');
    const { el, set } = field;
    const next = toggleFormat(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, marker);
    set(next.value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };
  const formatBar = (
    <div className="format-bar" onMouseDown={(e) => e.target.closest('button') && e.preventDefault()}>
      <button title="Negrita" onClick={() => applyFormat(FORMATS.bold.marker)}>
        <b>B</b>
      </button>
      <button title="Cursiva" onClick={() => applyFormat(FORMATS.italic.marker)}>
        <i>I</i>
      </button>
      <button title="Resaltado" onClick={() => applyFormat(FORMATS.highlight.marker)}>
        <mark>Resaltar</mark>
      </button>
    </div>
  );
  const moveOption = (from, to) => {
    if (to < 0 || to >= slide.options.length) return;
    const options = [...slide.options];
    options.splice(to, 0, options.splice(from, 1)[0]);
    updateSlide({ options });
  };

  const addToGallery = (img) =>
    !img.url.startsWith('data:') && setImagenes((list) => (list.some((x) => x.url === img.url) ? list : [...list, img]));

  return (
    <div className="editor-form">
      <fieldset className="card">
        <legend>Contenido</legend>
        <div className="row format-row">
          {formatBar}
          <span className="spacer" />
          <div className="format-bar" role="group" aria-label="Alineación del texto">
            {TEXT_ALIGNS.map((a) => (
              <button
                key={a.id}
                title={a.label}
                className={(style.textAlign || 'left') === a.id ? 'primary' : ''}
                onClick={() => updateStyle({ textAlign: a.id })}
              >
                <AlignIcon align={a.id} />
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">
          Selecciona un texto y pulsa <b>B</b>, <i>I</i> o <mark>Resaltar</mark> (pulsa otra vez para quitarlo). La
          alineación aplica a toda la diapositiva.
        </p>
        <label>
          Tipo
          <select
            value={slide.type}
            onChange={(e) => {
              const type = e.target.value;
              const options =
                type === 'poll' && slide.options.length < MIN_OPTIONS
                  ? [{ id: randomId(6), text: 'Opción 1' }, { id: randomId(6), text: 'Opción 2' }]
                  : slide.options;
              updateSlide({ type, options });
            }}
          >
            <option value="poll">Encuesta (se vota en el celular)</option>
            <option value="content">Contenido (solo se muestra)</option>
          </select>
        </label>
        <label>
          Título superior (opcional)
          <input value={slide.title} onChange={(e) => setField('title')(e.target.value)} {...track(setField('title'))} />
        </label>
        <label>
          {isPoll ? 'Caso clínico / texto (opcional)' : 'Texto'}
          <textarea
            rows={4}
            value={slide.body}
            onChange={(e) => setField('body')(e.target.value)}
            {...track(setField('body'))}
          />
        </label>
        <label>
          {isPoll ? 'Pregunta' : 'Título principal'}
          <input
            value={slide.question}
            onChange={(e) => setField('question')(e.target.value)}
            {...track(setField('question'))}
          />
        </label>
      </fieldset>

      {isPoll && (
        <fieldset className="card">
          <legend>Opciones de respuesta</legend>
          {formatBar}
          {slide.options.map((o, i) => (
            <div className="row option-row" key={o.id}>
              <span className="letter" style={{ '--accent': style.accent }}>
                {letter(i)}
              </span>
              <input value={o.text} onChange={(e) => setOption(i, e.target.value)} {...track((v) => setOption(i, v))} />
              {o.image ? (
                <button
                  className="option-photo-btn"
                  title="Quitar la foto de esta opción"
                  onClick={() => updateSlideWith((s) => ({ ...s, options: s.options.map((x, j) => (j === i ? { ...x, image: null } : x)) }))}
                >
                  <img src={o.image} alt="" />✕
                </button>
              ) : (
                <UploadButton
                  label="🖼"
                  maxSide={640}
                  title="Agregar una foto a esta opción"
                  onUploaded={(img) => {
                    addToGallery(img);
                    updateSlideWith((s) => ({ ...s, options: s.options.map((x, j) => (j === i ? { ...x, image: img.url } : x)) }));
                  }}
                  setError={setError}
                />
              )}
              <button title="Subir" disabled={i === 0} onClick={() => moveOption(i, i - 1)}>
                ↑
              </button>
              <button title="Bajar" disabled={i === slide.options.length - 1} onClick={() => moveOption(i, i + 1)}>
                ↓
              </button>
              <button
                title="Quitar"
                disabled={slide.options.length <= MIN_OPTIONS}
                onClick={() => updateSlide({ options: slide.options.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            </div>
          ))}
          <button
            disabled={slide.options.length >= MAX_OPTIONS}
            onClick={() => updateSlide({ options: [...slide.options, { id: randomId(6), text: `Opción ${slide.options.length + 1}` }] })}
          >
            + Agregar opción
          </button>
          <p className="muted small">
            Entre {MIN_OPTIONS} y {MAX_OPTIONS} opciones; las letras se asignan por orden. Con 🖼 cada opción puede llevar una
            foto (se ve en la proyección, en los botones del celular y en los resultados). Si cambias opciones durante una
            sesión en curso, los votos de opciones eliminadas dejan de contarse.
          </p>

          <div className="chart-picker">
            <span>Gráfico de resultados</span>
            <div className="row">
              {CHART_TYPES.map((c) => (
                <button
                  key={c.id}
                  className={style.chartType === c.id ? 'primary' : ''}
                  onClick={() => updateStyle({ chartType: c.id })}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </fieldset>
      )}

      <fieldset className="card">
        <legend>Diseño</legend>
        <span>Fondo</span>
        <div className="bg-picker">
          {[...BACKGROUNDS, ...imagenes.map((img) => ({ url: img.url, label: img.name, contentTop: null }))].map((bg) => (
            <button
              key={bg.url}
              className={`bg-option ${style.backgroundImage === bg.url ? 'is-selected' : ''}`}
              title={bg.label}
              onClick={() =>
                updateStyle({ backgroundImage: bg.url, ...(bg.contentTop !== null ? { contentTop: bg.contentTop } : {}) })
              }
            >
              <img src={bg.url} alt={bg.label} />
            </button>
          ))}
          <button
            className={`bg-option bg-option--none ${style.backgroundImage ? '' : 'is-selected'}`}
            onClick={() => updateStyle({ backgroundImage: '', contentTop: 0 })}
          >
            Sin imagen
          </button>
          <UploadButton
            label="Subir fondo…"
            onUploaded={(img) => {
              addToGallery(img);
              updateStyle({ backgroundImage: img.url });
            }}
            setError={setError}
          />
        </div>

        <div className="row">
          <label className="inline">
            Fondo
            <input type="color" value={style.background} onChange={(e) => updateStyle({ background: e.target.value })} />
          </label>
          <label className="inline">
            Texto
            <input type="color" value={style.textColor} onChange={(e) => updateStyle({ textColor: e.target.value })} />
          </label>
          <label className="inline">
            Acento
            <input type="color" value={style.accent} onChange={(e) => updateStyle({ accent: e.target.value })} />
          </label>
        </div>
        <Range
          label="Tamaño del texto"
          value={Math.round((style.textScale ?? 1) * 100)}
          min={60}
          max={160}
          unit="%"
          onChange={(v) => updateStyle({ textScale: v / 100 })}
        />
        <Range
          label="Espacio superior libre (cabecera de la imagen)"
          value={style.contentTop ?? 0}
          min={0}
          max={50}
          unit="%"
          onChange={(v) => updateStyle({ contentTop: v })}
        />
        <Range
          label="Oscurecer fondo"
          value={Math.round((style.overlay ?? 0) * 100)}
          min={0}
          max={85}
          unit="%"
          onChange={(v) => updateStyle({ overlay: v / 100 })}
        />
        <button onClick={applyDesignToAll}>Aplicar este diseño a todas las diapositivas</button>
      </fieldset>

      <fieldset className="card">
        <legend>Imagen en la diapositiva</legend>
        {slide.image ? (
          <>
            <div className="row">
              <img className="image-thumb" src={slide.image.url} alt="" />
              <label className="inline">
                Posición
                <select
                  value={slide.image.position}
                  onChange={(e) => updateSlide({ image: { ...slide.image, position: e.target.value } })}
                >
                  {IMAGE_POSITIONS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <button className="danger" onClick={() => updateSlide({ image: null })}>
                Quitar imagen
              </button>
            </div>
            <Range
              label="Tamaño de la imagen"
              value={slide.image.size}
              min={15}
              max={60}
              unit="% del ancho"
              onChange={(v) => updateSlide({ image: { ...slide.image, size: v } })}
            />
          </>
        ) : (
          <div className="row">
            <UploadButton
              label="Subir imagen…"
              onUploaded={(img) => {
                addToGallery(img);
                updateSlide({ image: { url: img.url, position: 'right', size: 35 } });
              }}
              setError={setError}
            />
            {imagenes.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value && updateSlide({ image: { url: e.target.value, position: 'right', size: 35 } })}
              >
                <option value="">Usar una imagen ya subida…</option>
                {imagenes.map((img) => (
                  <option key={img.url} value={img.url}>
                    {img.name}
                  </option>
                ))}
              </select>
            )}
            <UrlInput onSubmit={(url) => updateSlide({ image: { url, position: 'right', size: 35 } })} setError={setError} />
          </div>
        )}
      </fieldset>
    </div>
  );
}

function Range({ label, value, min, max, unit, onChange }) {
  return (
    <label>
      {label}: {value}
      {unit}
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function UploadButton({ label, title, onUploaded, setError, maxSide }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className={`button ${busy ? 'is-busy' : ''}`} title={title}>
      {busy ? 'Subiendo…' : label}
      <input
        type="file"
        accept="image/*"
        hidden
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files[0];
          e.target.value = '';
          if (!file) return;
          setError('');
          setBusy(true);
          try {
            onUploaded(await uploadImage(file, { maxSide }));
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </label>
  );
}

function UrlInput({ onSubmit, setError }) {
  const [url, setUrl] = useState('');
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        if (!validImageUrl(url)) return setError('La URL de la imagen no es válida (debe empezar por https:// o /).');
        onSubmit(url.trim());
        setUrl('');
      }}
    >
      <input placeholder="o pega una URL https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button disabled={!url}>Usar</button>
    </form>
  );
}

/** Four-line alignment icon (left / center / right / justify). */
function AlignIcon({ align }) {
  const widths = align === 'justify' ? [14, 14, 14, 14] : [14, 9, 14, 9];
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
      {widths.map((w, i) => {
        const x = align === 'center' ? (16 - w) / 2 : align === 'right' ? 16 - w - 1 : 1;
        return <rect key={i} x={x} y={1 + i * 3.3} width={w} height="1.8" rx="0.9" fill="currentColor" />;
      })}
    </svg>
  );
}
