// Yomara Lu · demo. Un solo reloj: gsap.ticker (Lenis y la escena 3D cuelgan de él).
import { FrameSeq } from './frames.js';

const $ = (s, r = document) => r.querySelector(s);
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 800 }) : setTimeout(r, 50)));
const root = document.documentElement;
const RM = root.classList.contains('rm');
const preloader = $('.preloader');
const hidePreloader = () => preloader && preloader.classList.add('is-done');

if (RM || !window.gsap || !window.ScrollTrigger) {
  hidePreloader(); // página estática: póster, cuadrícula y todo visible
} else {
  init();
}

function init() {
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const small = matchMedia('(max-width: 767px)').matches;
  const H = () => window.innerHeight;

  // Lenis solo en escritorio con puntero fino, conducido por gsap.ticker.
  let lenis = null;
  if (window.Lenis && matchMedia('(pointer: fine) and (min-width: 1024px)').matches) {
    lenis = new window.Lenis({ lerp: 0.1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(500, 33);
  }
  const scrollToY = (y) => (lenis ? lenis.scrollTo(y, { duration: 1.1 }) : window.scrollTo({ top: y, behavior: 'smooth' }));

  /* ---------- HERO: secuencia de video sincronizada con el scroll ---------- */
  const pad = (n) => String(n).padStart(3, '0');
  const heroSet = () => (matchMedia('(orientation: portrait)').matches ? 'hero-m' : 'hero-d');
  const heroSeq = new FrameSeq($('.hero__canvas'), 97, (i) => `assets/frames/${heroSet()}/f${pad(i + 1)}.webp`, small ? 1.25 : 1.5, small ? 2 : 3);
  heroSeq.load();
  matchMedia('(orientation: portrait)').addEventListener('change', () => heroSeq.reset());

  // Preloader: se va con el primer frame (o a los 1.2 s si la red tarda).
  const t0 = performance.now();
  heroSeq.firstReady.then(() => setTimeout(hidePreloader, Math.max(0, 550 - (performance.now() - t0))));
  setTimeout(hidePreloader, 1200);

  const hs = { f: 0 };
  const heroTl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: '.hero', start: 'top top', end: () => '+=' + H() * (small ? 2 : 2.5),
      pin: '.hero__stage', scrub: 0.4, invalidateOnRefresh: true,
    },
  });
  heroTl
    .to(hs, { f: 96, duration: 1, onUpdate: () => heroSeq.show(hs.f) }, 0)
    .to('.hero__intro', { z: -520, transformPerspective: 900, autoAlpha: 0, duration: 0.34, ease: 'power1.in' }, 0.02)
    .to('.motes', { yPercent: -18, duration: 1 }, 0)
    .fromTo('.hero__end', { autoAlpha: 0, scale: 0.9 }, { autoAlpha: 1, scale: 1, duration: 0.2, ease: 'power2.out' }, 0.74);

  const motes = $('.motes');
  new IntersectionObserver(([e]) => motes.classList.toggle('is-paused', !e.isIntersecting)).observe($('.hero'));

  /* ---------- SERVICIOS: profundidad (tilt con puntero fino + parallax interno) ---------- */
  const mm = gsap.matchMedia();
  // Un solo trigger para todo el grupo de tarjetas (antes uno por tarjeta).
  gsap.fromTo('.card__media img', { yPercent: -6 }, {
    yPercent: 6, ease: 'none',
    scrollTrigger: { trigger: '.cards', start: 'top bottom', end: 'bottom top', scrub: 0.3 },
  });
  mm.add('(pointer: fine) and (min-width: 768px)', () => {
    const off = [];
    document.querySelectorAll('.card').forEach((card) => {
      const rx = gsap.quickTo(card, 'rotationX', { duration: 0.5, ease: 'power3' });
      const ry = gsap.quickTo(card, 'rotationY', { duration: 0.5, ease: 'power3' });
      let box = null;
      const enter = () => { box = card.getBoundingClientRect(); };
      const move = (e) => {
        if (!box) enter();
        rx(((e.clientY - box.top) / box.height - 0.5) * -7);
        ry(((e.clientX - box.left) / box.width - 0.5) * 9);
      };
      const leave = () => { box = null; rx(0); ry(0); };
      card.addEventListener('pointerenter', enter);
      card.addEventListener('pointermove', move);
      card.addEventListener('pointerleave', leave);
      off.push(() => { card.removeEventListener('pointerenter', enter); card.removeEventListener('pointermove', move); card.removeEventListener('pointerleave', leave); gsap.set(card, { rotationX: 0, rotationY: 0 }); });
    });
    return () => off.forEach((f) => f());
  });

  /* ---------- PRODUCTOS 360° (Three.js diferido) ---------- */
  setupProducts({ gsap, ScrollTrigger, small, H, scrollToY });

  /* ---------- RITUAL: segundo video sincronizado ---------- */
  const velaSeq = new FrameSeq($('.ritual__canvas'), 73, (i) => `assets/frames/vela/f${pad(i + 1)}.webp`, small ? 1.25 : 1.5, small ? 2 : 3);
  const vs = { f: 0 };
  gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: '.ritual__stage', start: 'top top', end: () => '+=' + H() * 1.5,
      pin: true, scrub: 0.4, invalidateOnRefresh: true,
    },
  }).to(vs, { f: 72, duration: 1, onUpdate: () => velaSeq.show(vs.f) });
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { velaSeq.load(); io.disconnect(); } }, { rootMargin: '200% 0px' });
  io.observe($('.ritual'));

  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh());
}

function setupProducts({ gsap, ScrollTrigger, small, H, scrollToY }) {
  const stage = $('.p360');
  const items = [...document.querySelectorAll('.prod')].map((li) => {
    const price = li.querySelector('.prod__price');
    return {
      slug: li.dataset.slug,
      name: li.querySelector('h3').textContent,
      price: price.firstChild.textContent.trim(),
      promo: li.hasAttribute('data-promo'),
      desc: li.querySelector('.prod__desc').textContent,
      href: li.querySelector('a').href,
      alt: li.querySelector('img').alt,
    };
  });
  const N = items.length;
  // El contexto de la detección es el que usará Three.js (crear otro en pleno scroll cuesta cientos de ms).
  const glCanvas = document.createElement('canvas');
  let gl = null;
  try {
    gl = glCanvas.getContext('webgl2', {
      alpha: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false,
      antialias: !small && (window.devicePixelRatio || 1) <= 1, powerPreference: 'high-performance',
    });
  } catch (e) { gl = null; }
  if (!gl) return; // sin WebGL2 (Three.js lo exige): queda la cuadrícula HTML

  stage.hidden = false;
  const state = { target: 0, idx: -1 };
  const st = ScrollTrigger.create({
    trigger: stage, start: 'top top', end: () => '+=' + H() * (small ? 4 : 5),
    pin: true, invalidateOnRefresh: true,
    snap: { snapTo: 1 / N, duration: { min: 0.2, max: 0.6 }, delay: 0.1, ease: 'power1.inOut' },
    onUpdate: (self) => { state.target = self.progress; setIndex(Math.round(self.progress * N)); scene && scene.wake(); },
  });

  // Capa HTML accesible con el producto al frente (crossfade).
  const text = $('.p360__text', stage), wa = $('.p360__wa', stage);
  const prev = $('.p360__prev', stage), next = $('.p360__next', stage);
  let swapT = 0;
  function fill(i) {
    const p = items[i % N];
    $('.p360__i', stage).textContent = (i % N) + 1;
    $('.p360__name', stage).textContent = p.name;
    $('.p360__price', stage).innerHTML = (p.price || 'Consultar precio') + (p.promo ? ' <span class="promo">10% comprando 3 o más</span>' : '');
    $('.p360__desc', stage).textContent = p.desc;
    wa.href = p.href;
    wa.setAttribute('aria-label', 'Pedir por WhatsApp: ' + p.name);
  }
  function setIndex(i) {
    if (i === state.idx) return;
    const first = state.idx < 0;
    state.idx = i;
    prev.disabled = i <= 0;
    next.disabled = i >= N;
    if (first) return fill(i);
    text.classList.add('is-swap');
    clearTimeout(swapT);
    swapT = setTimeout(() => { fill(state.idx); text.classList.remove('is-swap'); }, 180);
  }
  setIndex(0);
  const go = (d) => {
    const i = Math.min(N, Math.max(0, state.idx + d));
    scrollToY(st.start + (i / N) * (st.end - st.start) + 1);
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  });

  // Al primer scroll: modulepreload de three (descarga + compilación fuera del hilo principal),
  // para que el import de abajo solo evalúe y no meta un long task en mitad del scroll.
  addEventListener('scroll', () => idle().then(() => {
    for (const f of ['./vendor/three.module.min.js', './ring.js']) {
      const l = document.createElement('link');
      l.rel = 'modulepreload';
      l.href = new URL(f, import.meta.url).href;
      document.head.appendChild(l);
    }
  }), { once: true, passive: true });

  // Three.js solo cuando la sección se acerca.
  let scene = null;
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    Promise.all([import('./vendor/three.module.min.js'), import('./ring.js')])
      .then(([THREE, { createRing }]) => idle().then(() => { scene = createRing(THREE, { mount: $('.p360__gl', stage), canvas: glCanvas, context: gl, items, small, state, gsap }); }))
      .catch((err) => { console.warn('360 no disponible, se muestra la cuadrícula:', err); st.kill(); stage.hidden = true; ScrollTrigger.refresh(); });
  }, { rootMargin: '250% 0px' });
  io.observe(stage);
}
