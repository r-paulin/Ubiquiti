import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@base-ui/react/button';
import { Drawer } from '@base-ui/react/drawer';
import { Progress } from '@base-ui/react/progress';
import { Tooltip } from '@base-ui/react/tooltip';
import { bind, defineTheme, glass, setTheme } from '@anaarsonist/ruido';
import { room } from '@anaarsonist/ruido/effects';
import { knock, struck, tone } from '@anaarsonist/ruido/layers';

// The "felt" soundpack (ruido.ana.sh/soundpacks) ships only as a website
// playground definition, so its tap cue is reproduced here verbatim.
// Buttons play it at subtle emphasis, where the from:"normal"/"strong"
// layers drop out and only the struck-marimba hit remains.
const feltTap = defineTheme({
  name: 'felt-tap',
  extends: glass,
  space: room({ decay: 0.7, predelay: 0.012, damping: 0.7, tone: 2600, mix: 0.12 }),
  cues: {
    tap: {
      gain: 0.99,
      vary: { pitch: 0.01, level: 0.1 },
      layers: [
        struck({
          frequency: 698.46,
          material: 'marimba',
          attack: 0.006,
          decay: 0.16,
          peak: 0.1,
          hardness: 700,
          contact: 0.03,
        }),
        tone({ frequency: 349.23, attack: 0.008, decay: 0.12, peak: 0.05, from: 'normal' }),
        knock(175, { attack: 0.004, decay: 0.05, peak: 0.12, from: 'strong' }),
      ],
    },
  },
});
const iconBase = `${import.meta.env.BASE_URL}icons/`;
const menuOpenUrl = `${iconBase}menu-open.svg`;
const closeUrl = `${iconBase}close.svg`;
const chevronBackwardUrl = `${iconBase}chevron-backward.svg`;
const chevronRightUrl = `${iconBase}chevron-right.svg`;

export interface SlideMeta {
  slug: string;
  title: string;
}

interface Props {
  slides: SlideMeta[];
}

function indexFromHash(slides: SlideMeta[]): number {
  const slug = decodeURIComponent(location.hash.replace(/^#\/?/, '').split(/[?#]/)[0] ?? '');
  const found = slides.findIndex((s) => s.slug === slug);
  return found >= 0 ? found : 0;
}

type AnimEl = HTMLElement & { deckTransition?: object };

const PUSH_DURATION = 480;
const PUSH_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

export default function DeckControls({ slides }: Props) {
  const total = slides.length;
  const [index, setIndex] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const indexRef = useRef(0);
  const directionRef = useRef(0);
  const settledIndexRef = useRef(0);
  const tocListRef = useRef<HTMLOListElement | null>(null);
  const firstSyncRef = useRef(true);

  const clampIndex = useCallback(
    (value: number) => Math.max(0, Math.min(total - 1, value)),
    [total],
  );

  const goTo = useCallback(
    (next: number) => {
      const target = clampIndex(next);
      directionRef.current = Math.sign(target - indexRef.current);
      indexRef.current = target;
      setIndex(target);
    },
    [clampIndex],
  );

  /**
   * Reflects state onto the server-rendered slides: visibility, video
   * play/pause, and a directional push transition (WAAPI) when moving
   * between slides — the outgoing slide is pushed off-screen while the
   * incoming one follows it in, like adjacent panels on a rail.
   */
  const syncDom = useCallback((active: number) => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>('[data-slide]'));
    const direction = directionRef.current;
    directionRef.current = 0;
    const previous = settledIndexRef.current;
    settledIndexRef.current = active;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canAnimate =
      direction !== 0 &&
      previous !== active &&
      !reduceMotion &&
      typeof Element.prototype.animate === 'function';

    sections.forEach((section, i) => {
      section.getAnimations().forEach((animation) => animation.cancel());
      if (i === active) section.setAttribute('data-active', '');
      else section.removeAttribute('data-active');
      if (i !== active && i !== previous) section.removeAttribute('data-leaving');

      const video = section.querySelector<HTMLVideoElement>('video');
      if (!video) return;
      if (i === active) {
        if (video.dataset.videoMode === 'ambient') {
          video.play().catch(() => {
            /* Autoplay can be rejected (e.g. data-saver); poster stays visible. */
          });
        }
      } else {
        video.pause();
        if (video.dataset.videoMode === 'ambient') {
          try {
            video.currentTime = 0;
          } catch {
            /* Not ready yet — harmless. */
          }
        }
      }
    });
    document.documentElement.dataset.slideIndex = String(active);

    if (!canAnimate) {
      sections.forEach((section, i) => {
        if (i !== active) section.removeAttribute('data-leaving');
        section.style.zIndex = '';
      });
      return;
    }

    const prevEl = sections[previous];
    const nextEl = sections[active];
    if (!prevEl || !nextEl) return;

    prevEl.setAttribute('data-leaving', '');
    prevEl.style.zIndex = '1';
    nextEl.style.zIndex = '2';

    const token = {};
    (prevEl as AnimEl).deckTransition = token;
    (nextEl as AnimEl).deckTransition = token;

    const outDistance = direction > 0 ? '-100%' : '100%';
    const inFrom = direction > 0 ? '100%' : '-100%';
    const outAnim = prevEl.animate(
      [{ transform: 'translateX(0)' }, { transform: `translateX(${outDistance})` }],
      { duration: PUSH_DURATION, easing: PUSH_EASING, fill: 'forwards' },
    );
    const inAnim = nextEl.animate(
      [{ transform: `translateX(${inFrom})` }, { transform: 'translateX(0)' }],
      { duration: PUSH_DURATION, easing: PUSH_EASING, fill: 'backwards' },
    );

    const cleanup = () => {
      const prev = prevEl as AnimEl;
      const next = nextEl as AnimEl;
      if (prev.deckTransition !== token) return;
      prev.deckTransition = undefined;
      next.deckTransition = undefined;
      prevEl.removeAttribute('data-leaving');
      prevEl.style.zIndex = '';
      nextEl.style.zIndex = '';
      outAnim.cancel();
      inAnim.cancel();
    };
    outAnim.onfinish = cleanup;
    window.setTimeout(cleanup, PUSH_DURATION + 150);
  }, []);

  // Initial slide comes from the pre-paint boot script / URL hash; then
  // keep React state in step with browser Back/Forward.
  useEffect(() => {
    const boot = Number(document.documentElement.dataset.slideIndex);
    const initial =
      document.documentElement.dataset.deck && Number.isFinite(boot)
        ? clampIndex(boot)
        : indexFromHash(slides);
    syncDom(initial);
    goTo(initial);

    const onPopState = () => goTo(indexFromHash(slides));
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, [clampIndex, goTo, slides, syncDom]);

  // Keep the DOM, videos and URL hash in step with the active slide.
  // The very first run is skipped for the hash write (mount effect above
  // already synced the correct slide) to avoid duplicate history entries.
  useEffect(() => {
    indexRef.current = index;
    syncDom(index);
    if (firstSyncRef.current) {
      firstSyncRef.current = false;
      return;
    }
    const slug = slides[index]?.slug;
    if (slug) {
      const target = `#/${slug}`;
      if (location.hash !== target) history.pushState(null, '', target);
    }
  }, [index, slides, syncDom]);

  // Keyboard navigation. Ignored while the drawer is open, while a
  // modifier is held, or when focus is in a video/form control.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (drawerOpen || event.metaKey || event.altKey || event.ctrlKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('video, input, textarea, select, [contenteditable="true"]')) return;

      const current = indexRef.current;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        goTo(current + 1);
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        goTo(current - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        goTo(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        goTo(total - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, goTo, total]);

  // Touch swipe on the slide area (not on links/buttons/video controls).
  useEffect(() => {
    let start: { x: number; y: number } | null = null;

    const onStart = (event: TouchEvent) => {
      if (drawerOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('video, a, button, input, textarea, select')) return;
      const touch = event.changedTouches[0];
      if (touch) start = { x: touch.clientX, y: touch.clientY };
    };

    const onEnd = (event: TouchEvent) => {
      const from = start;
      start = null;
      if (drawerOpen || !from) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        goTo(indexRef.current + (dx < 0 ? 1 : -1));
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  }, [drawerOpen, goTo]);

  // Preload the next slide's image (videos only show their poster until active).
  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>('[data-slide]');
    const nextImage = sections[index + 1]?.querySelector('img');
    if (nextImage?.src) {
      const preload = new Image();
      preload.src = nextImage.src;
    }
  }, [index]);

  // Felt tap sounds (subtle) on any button tap. bind() delegates at the
  // document root, so dynamically mounted TOC items are covered too;
  // ruido skips disabled buttons itself.
  useEffect(() => {
    setTheme(feltTap);
    return bind();
  }, []);

  // Centre the active TOC item when the drawer opens (40+ items scroll).
  useEffect(() => {
    if (!drawerOpen) return;
    const frame = requestAnimationFrame(() => {
      const list = tocListRef.current;
      const active = list?.querySelector<HTMLElement>('[aria-current="true"]');
      if (!list || !active) return;
      const listRect = list.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      list.scrollTop +=
        activeRect.top - listRect.top - list.clientHeight / 2 + activeRect.height / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [drawerOpen, index]);

  const percent = total > 0 ? ((index + 1) / total) * 100 : 0;
  const canPrev = index > 0;
  const canNext = index < total - 1;

  return (
    <>
      <Drawer.Root
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        swipeDirection="right"
        modal={false}
      >
        {/*
          Non-modal drawer, so the trigger stays a real clickable button
          (not aria-hidden) fixed above the panel; its icon morphs
          menu_open <-> close via [data-popup-open] (see global.css).
        */}
        <Drawer.Trigger
          className="deck-menu-btn deck-chrome"
          data-ruido="tap"
          data-ruido-on="press"
          data-ruido-emphasis="subtle"
          aria-label={drawerOpen ? 'Close table of contents' : 'Open table of contents'}
        >
          <span className="menu-icon" aria-hidden="true">
            <img
              className="menu-icon__layer menu-icon__layer--open"
              src={menuOpenUrl}
              alt=""
              width={32}
              height={32}
              draggable={false}
            />
            <img
              className="menu-icon__layer menu-icon__layer--close"
              src={closeUrl}
              alt=""
              width={32}
              height={32}
              draggable={false}
            />
          </span>
        </Drawer.Trigger>

        <Drawer.Portal>
          <Drawer.Backdrop className="drawer-backdrop" />
          <Drawer.Viewport className="drawer-viewport">
            <Drawer.Popup className="drawer-popup">
              <Drawer.Content className="drawer-content">
                <Drawer.Title className="sr-only">Table of contents</Drawer.Title>
                <Drawer.Description className="sr-only">
                  Choose a slide to jump to it.
                </Drawer.Description>
                <ol className="toc-list" ref={tocListRef}>
                  {slides.map((slide, i) => (
                    <li key={slide.slug}>
                      <Button
                        type="button"
                        data-ruido="tap"
                        data-ruido-on="press"
                        data-ruido-emphasis="subtle"
                        className={`toc-item${i === index ? ' is-active' : ''}`}
                        aria-current={i === index ? 'true' : undefined}
                        onClick={() => {
                          goTo(i);
                          setDrawerOpen(false);
                        }}
                      >
                        {slide.title}
                      </Button>
                    </li>
                  ))}
                </ol>
              </Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>

      <footer className="deck-chrome deck-footer">
        <Tooltip.Provider delay={600}>
          <Progress.Root
            className="deck-progress"
            value={percent}
            aria-label="Presentation progress"
            getAriaValueText={() => `Slide ${index + 1} of ${total}`}
          >
            <Progress.Track className="deck-progress__track">
              <Progress.Indicator className="deck-progress__indicator" />
            </Progress.Track>
          </Progress.Root>

          <div className="deck-nav">
            <Tooltip.Root>
              <Tooltip.Trigger
                render={
                  <Button
                    type="button"
                    data-ruido="tap"
                    data-ruido-on="press"
                    data-ruido-emphasis="subtle"
                    className="deck-nav-btn"
                    aria-label="Previous slide"
                    disabled={!canPrev}
                    onClick={() => goTo(index - 1)}
                  >
                    <img
                      src={chevronBackwardUrl}
                      alt=""
                      width={32}
                      height={32}
                      draggable={false}
                    />
                  </Button>
                }
              />
              <Tooltip.Portal>
                <Tooltip.Positioner side="top" sideOffset={8}>
                  <Tooltip.Popup className="deck-tooltip">
                    Previous slide
                    <Tooltip.Arrow className="deck-tooltip__arrow" />
                  </Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>

            <Tooltip.Root>
              <Tooltip.Trigger
                render={
                  <Button
                    type="button"
                    data-ruido="tap"
                    data-ruido-on="press"
                    data-ruido-emphasis="subtle"
                    className="deck-nav-btn"
                    aria-label="Next slide"
                    disabled={!canNext}
                    onClick={() => goTo(index + 1)}
                  >
                    <img
                      src={chevronRightUrl}
                      alt=""
                      width={32}
                      height={32}
                      draggable={false}
                    />
                  </Button>
                }
              />
              <Tooltip.Portal>
                <Tooltip.Positioner side="top" sideOffset={8}>
                  <Tooltip.Popup className="deck-tooltip">
                    Next slide
                    <Tooltip.Arrow className="deck-tooltip__arrow" />
                  </Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>
          </div>
        </Tooltip.Provider>
      </footer>

      <p className="sr-only" aria-live="polite">
        {slides[index] ? `Slide ${index + 1} of ${total}: ${slides[index].title}` : ''}
      </p>
    </>
  );
}
