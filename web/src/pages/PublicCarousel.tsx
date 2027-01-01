import { useEffect, useRef, useState } from 'react';
import { nextIndex } from '../data/publicfigures';
import type { Slide } from '../data/publicsite';
import { bi, fmtNum, useLang } from '../i18n';

/**
 * The photographs at the top of the public page.
 *
 * Deliberately plain: no library, no transform-heavy transition, no touch
 * gesture handler. It is a stack of <img> with one of them shown, moved by
 * two buttons and a row of dots. On the phone this page is written for, the
 * cost of a carousel is the pictures themselves, and everything else should
 * be as close to free as it can be.
 *
 * It advances on its own, because a carousel nobody touches is a photograph,
 * but it stops the moment somebody is reading it -- on hover, on focus, and
 * for anyone who has asked their machine for less motion.
 */

const EVERY = 6000;

export default function PublicCarousel({ slides }: { slides: Slide[] }) {
  const lang = useLang();
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // A slide being removed while somebody is looking at the last one would
  // otherwise leave the carousel pointing past the end.
  useEffect(() => {
    if (at >= slides.length) setAt(0);
  }, [slides.length, at]);

  useEffect(() => {
    if (held || slides.length < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setAt((i) => nextIndex(i, slides.length)), EVERY);
    return () => window.clearInterval(t);
  }, [held, slides.length]);

  if (!slides.length) return null;

  const go = (step: number) => setAt((i) => nextIndex(i, slides.length, step));
  const shown = slides[Math.min(at, slides.length - 1)];

  return (
    <section
      className="pub-car"
      aria-label={bi('Photographs of the school', 'বিদ্যালয়ের ছবি', lang)}
      ref={box}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      }}
    >
      <div className="pub-car-stage">
        {slides.map((s, i) => (
          <img
            key={s.slideId}
            className={i === at ? 'pub-car-img on' : 'pub-car-img'}
            src={s.jpeg}
            /* A caption is a description; without one the picture is
               decoration and a screen reader should skip it, not read a
               filename at somebody. */
            alt={s.caption || ''}
            aria-hidden={i === at ? undefined : true}
            loading={i === 0 ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
          />
        ))}

        {slides.length > 1 ? (
          <>
            <button type="button" className="pub-car-arrow left"
              onClick={() => go(-1)} aria-label={bi('Previous photograph', 'আগের ছবি', lang)}>‹</button>
            <button type="button" className="pub-car-arrow right"
              onClick={() => go(1)} aria-label={bi('Next photograph', 'পরের ছবি', lang)}>›</button>
          </>
        ) : null}

        {shown.caption ? <div className="pub-car-cap">{shown.caption}</div> : null}
      </div>

      {slides.length > 1 ? (
        <div className="pub-car-dots">
          {slides.map((s, i) => (
            <button
              key={s.slideId}
              type="button"
              className={i === at ? 'pub-car-dot on' : 'pub-car-dot'}
              aria-label={bi(`Photograph ${i + 1} of ${slides.length}`, `${fmtNum(slides.length, lang)}টি ছবির ${fmtNum(i + 1, lang)} নম্বর ছবি`, lang)}
              aria-current={i === at ? 'true' : undefined}
              onClick={() => setAt(i)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
