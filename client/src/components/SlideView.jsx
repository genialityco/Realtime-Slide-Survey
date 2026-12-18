import { useEffect, useLayoutEffect, useRef } from 'react';
import PollChart from './PollChart.jsx';
import { letter } from '../letter.js';
import { Rich } from '../rich.jsx';

/**
 * Renders a slide with its own visual config.
 * - variant "stage": fixed 16:9 canvas whose text scales with its width (projector, editor, presenter).
 * - variant "mobile": full-width, auto height (audience phones).
 * For polls, pass `results` to show the chart instead of the options (or `renderOptions` to make them interactive).
 * `editor` (slide editor only) makes every text box editable in place:
 *   { selected: 'title' | 'body' | 'question' | 'option:2' | null, select(field), change(field, text), format(marker) }
 */
export default function SlideView({ slide, results, renderOptions, variant = 'stage', footer, hideBody = false, editor }) {
  const rootRef = useRef(null);
  const contentRef = useRef(null);
  useAutoFit(variant === 'stage', rootRef, contentRef, [slide, results, footer, hideBody]);
  const style = slide.style || {};
  const contentTop = Number(style.contentTop) || 0;
  const picture = slide.image?.url ? slide.image : null;
  const hasText = Boolean(editor || slide.title || slide.question || slide.body || slide.type === 'poll');
  const hasContent = hasText || picture;
  const showBody = (slide.body || editor) && !hideBody && !(variant === 'stage' && results && slide.type === 'poll');
  const texts = style.texts || {};
  // Options with photos are laid out as cards (photo above, letter and text below).
  const photos = slide.type === 'poll' && slide.options.some((o) => o.image);
  // Own colour / size of a text box (size multiplies the slide's text size through --el).
  const boxStyle = (box) => (texts[box] ? { color: texts[box].color, '--el': texts[box].size } : undefined);
  /** A text box: plain rich text, or (in the editor) a click-to-edit box. */
  const box = (Tag, className, field, styleBox, text, { placeholder, multiline = false } = {}) => {
    const selected = editor?.selected === field;
    return (
      <Tag
        className={`${className} ${editor ? 'editable' : ''} ${selected ? 'is-editing' : ''}`}
        style={boxStyle(styleBox)}
        data-field={field}
        onClick={editor && !selected ? (e) => (e.stopPropagation(), editor.select(field)) : undefined}
      >
        {selected ? (
          <InlineEdit value={text} multiline={multiline} editor={editor} field={field} />
        ) : text ? (
          <Rich text={text} />
        ) : editor ? (
          <span className="editable__placeholder">{placeholder}</span>
        ) : null}
      </Tag>
    );
  };
  const image = style.backgroundImage ? `url("${style.backgroundImage}")` : undefined;
  // On phones only the header band of the image is shown; text flows below it on the plain colour.
  const banner = variant === 'mobile' && hasContent && image && contentTop > 0;
  const position = picture ? (variant === 'mobile' ? 'top' : picture.position) : null;

  return (
    <div
      ref={rootRef}
      className={`slide slide--${variant} slide--align-${style.textAlign || 'left'} ${hasContent ? '' : 'slide--image-only'}`}
      style={{
        backgroundColor: style.background,
        backgroundImage: banner ? undefined : image,
        color: style.textColor,
        '--accent': style.accent,
        '--slide-bg': style.background,
        '--content-top': contentTop,
        '--overlay': Number(style.overlay) || 0,
        '--text-scale': Number(style.textScale) || 1,
        '--image-size': picture ? `${picture.size}%` : undefined,
      }}
    >
      {banner && <div className="slide__banner" style={{ backgroundImage: image }} />}
      {hasContent && (
        <div className="slide__content" ref={contentRef}>
          <div className={`slide__layout ${position ? `slide__layout--${position}` : ''}`}>
            {picture && (
              <img
                className={`slide__picture ${editor ? 'editable' : ''} ${editor?.selected === 'picture' ? 'is-editing' : ''}`}
                data-field="picture"
                src={picture.url}
                alt=""
                onClick={editor ? (e) => (e.stopPropagation(), editor.select('picture')) : undefined}
              />
            )}
            {hasText && (
              <div className="slide__text">
                {(slide.title || editor) &&
                  box('div', 'slide__kicker', 'title', 'title', slide.title, { placeholder: 'Título superior (opcional)' })}
                {showBody &&
                  box('p', 'slide__body', 'body', 'body', slide.body, {
                    placeholder: slide.type === 'poll' ? 'Caso / texto (opcional)' : 'Texto (opcional)',
                    multiline: true,
                  })}
                {(slide.question || editor) &&
                  box('h2', 'slide__question', 'question', 'question', slide.question, {
                    placeholder: slide.type === 'poll' ? 'Escribe la pregunta' : 'Título principal',
                  })}
                {slide.type === 'poll' &&
                  (results ? (
                    <PollChart results={results} chartType={style.chartType} />
                  ) : renderOptions ? (
                    renderOptions(slide.options)
                  ) : (
                    <ol
                      className={`slide__options ${photos ? 'slide__options--photos' : ''}`}
                      style={{ ...boxStyle('options'), '--option-count': slide.options.length }}
                    >
                      {slide.options.map((o, i) => (
                        <li key={o.id ?? i}>
                          {photos &&
                            (o.image ? (
                              <img className="option-photo" src={o.image} alt="" />
                            ) : (
                              <span className="option-photo option-photo--empty" />
                            ))}
                          <span className="option-line">
                            <span className="letter">{letter(i)}</span>
                            {box('span', 'slide__option-text', `option:${i}`, null, o.text, { placeholder: 'Opción' })}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ))}
                {slide.winnerCards?.length > 0 && (
                  // Filled in by withWinners (admin views): the winners' photos with their names.
                  <ol className="slide__options slide__options--photos slide__winners" style={boxStyle('options')}>
                    {slide.winnerCards.map((o) => (
                      <li key={o.id}>
                        {o.image ? (
                          <img className="option-photo" src={o.image} alt="" />
                        ) : (
                          <span className="option-photo option-photo--empty" />
                        )}
                        <span className="option-line">
                          <span className="slide__option-text">{o.text}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>
          {footer && <div className="slide__footer">{footer}</div>}
        </div>
      )}
    </div>
  );
}

/** In-place text editing: an auto-growing textarea that looks like the slide text it replaces. */
function InlineEdit({ value, multiline, editor, field }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  });
  useEffect(() => {
    const el = ref.current;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const onKeyDown = (e) => {
    if (e.key === 'Escape') return editor.select(null);
    if (e.key === 'Enter' && !multiline) return e.preventDefault();
    const shortcut = (e.ctrlKey || e.metaKey) && { b: '**', i: '*' }[e.key.toLowerCase()];
    if (shortcut) {
      e.preventDefault();
      editor.format(shortcut);
    }
  };
  return (
    <textarea
      ref={ref}
      className="inline-edit"
      rows={1}
      value={value}
      spellCheck
      onChange={(e) => editor.change(field, e.target.value)}
      onKeyDown={onKeyDown}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/**
 * Stage slides have a fixed 16:9 box: when the content does not fit (long texts, many options, big text size,
 * an image…), shrink everything proportionally (--fit) until it does. Re-runs when the slide is resized.
 */
function useAutoFit(enabled, rootRef, contentRef, deps) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    if (!enabled || !root || !content) return;
    const fit = () => {
      let f = 1;
      root.style.setProperty('--fit', '1');
      while (content.scrollHeight > content.clientHeight + 1 && f > 0.4) {
        f = Math.round((f - 0.04) * 100) / 100;
        root.style.setProperty('--fit', String(f));
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
}
