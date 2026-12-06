// Anillo 360° de productos reales (Three.js). Render bajo demanda desde gsap.ticker.
// Perf: texturas pre-renderizadas (card-<slug>-<W>.webp) decodificadas fuera del hilo principal y
// subidas a la GPU de a una por frame; tarjeta + reflejo en una sola malla (12 draw calls en vez de 24);
// pétalos animados en el vertex shader (sin reescribir buffers).
export function createRing(THREE, { mount, canvas, context, items, small, state, gsap }) {
  const N = items.length;
  const FOG = 0x1f3329;
  const dpr = window.devicePixelRatio || 1;
  const renderer = new THREE.WebGLRenderer({ canvas, context }); // contexto ya creado en main.js (sin AA salvo escritorio dpr 1)
  renderer.setPixelRatio(Math.min(dpr, small ? 1 : 1.5));
  renderer.setClearColor(FOG, 1);
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG, small ? 4.6 : 5.4, small ? 10.5 : 12.5);
  const R = small ? 2.9 : 4.6;
  const W = small ? 1.3 : 1.7, Hc = W * 1.25;
  const camera = new THREE.PerspectiveCamera(small ? 50 : 36, 1, 0.1, 60);
  const camZ = R + (small ? 4.4 : 5.6);
  // Escritorio: el anillo se corre a la derecha para dejar la ficha del producto a la izquierda.
  const offX = small ? 0 : -1.75;
  camera.position.set(offX, small ? 0.8 : 0.95, camZ);
  const look = new THREE.Vector3(offX, small ? -0.3 : 0.05, R - 1.2);
  camera.lookAt(look);

  // Piso: halo suave bajo el anillo.
  const floorTex = new THREE.CanvasTexture(radial(256, ['rgba(169,191,168,.28)', 'rgba(46,75,60,.18)', 'rgba(31,51,41,0)']));
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(R + 2.4, 48),
    new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -Hc / 2 - 0.02;
  floor.matrixAutoUpdate = false;
  floor.updateMatrix();
  scene.add(floor);

  // Tarjeta + reflejo en una geometría: el reflejo es un quad invertido debajo, con alfa por vértice
  // (equivale al antiguo alphaMap en degradado 0→150/255 × opacidad .32).
  const RA = 0.32 * 150 / 255, y0 = -Hc / 2 - 0.06 - Hc / 2 - Hc / 2; // base del reflejo
  const geo = new THREE.BufferGeometry();
  const x = W / 2, top = Hc / 2, bot = -Hc / 2, rTop = -Hc / 2 - 0.06;
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -x, bot, 0, x, bot, 0, x, top, 0, -x, top, 0, // tarjeta
    -x, y0, 0, x, y0, 0, x, rTop, 0, -x, rTop, 0, // reflejo
  ], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 0, 0, 0], 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute([
    1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, RA, 1, 1, 1, RA,
  ], 4));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);

  const ring = new THREE.Group();
  scene.add(ring);
  const pending = [];
  const cards = items.map((p, i) => {
    const a = (i / N) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = a;
    const mat = new THREE.MeshBasicMaterial({ color: 0x2e4b3c, transparent: true, vertexColors: true });
    const card = new THREE.Mesh(geo, mat);
    card.position.z = R;
    pivot.add(card);
    ring.add(pivot);
    loadCard(p, small).then((bmp) => {
      const tex = new THREE.Texture(bmp);
      tex.flipY = false; // el ImageBitmap ya viene invertido
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      pending.push({ tex, mat });
      pump();
    }).catch(() => {});
    return { card, a };
  });

  // Subida a GPU escalonada: una textura por frame del ticker.
  let pumping = false;
  function pump() {
    if (pumping) return;
    pumping = true;
    const up = () => {
      const t = pending.shift();
      if (t) {
        renderer.initTexture(t.tex);
        t.mat.map = t.tex; t.mat.color.set(0xffffff); t.mat.needsUpdate = true;
        dirty = true;
        wake();
      }
      if (!pending.length) { pumping = false; gsap.ticker.remove(up); precompile(); } // con map cambia el programa
    };
    gsap.ticker.add(up);
  }

  // Pétalos de loto flotando (pocos en móvil). La subida y el reciclado van en el vertex shader.
  const P = small ? 12 : 35, span = Hc + 2.2;
  const pos = new Float32Array(P * 3), speed = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    const ang = Math.random() * Math.PI * 2, rad = 1 + Math.random() * (R + 2.5);
    pos[i * 3] = Math.cos(ang) * rad;
    pos[i * 3 + 1] = Math.random() * span;
    pos[i * 3 + 2] = Math.sin(ang) * rad;
    speed[i] = 0.05 + Math.random() * 0.12;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('speed', new THREE.BufferAttribute(speed, 1));
  const pMat = new THREE.PointsMaterial({
    size: small ? 0.09 : 0.075, map: new THREE.CanvasTexture(radial(64, ['rgba(255,220,236,1)', 'rgba(242,166,203,.6)', 'rgba(242,166,203,0)'])),
    transparent: true, depthWrite: false, opacity: 0.9,
  });
  const uTime = { value: 0 };
  pMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', `uniform float uTime;\nattribute float speed;\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.y = mod(position.y + speed * uTime, ${span.toFixed(3)}) - ${(Hc / 2).toFixed(3)};`);
  };
  const petals = new THREE.Points(pGeo, pMat);
  petals.frustumCulled = false; // y se calcula en el shader
  scene.add(petals);

  let visible = false, running = false, cur = state.target, idle = 0, dirty = true, odd = false;
  function resize() {
    const w = mount.clientWidth, h = mount.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
    wake();
  }
  new ResizeObserver(resize).observe(mount);
  resize();

  // Bucle: solo con la sección en pantalla y la pestaña visible (gsap.ticker se detiene en pestañas ocultas).
  const TWO_PI = Math.PI * 2, step = TWO_PI / N;
  function tick(time, dtMs) {
    const dt = Math.min(dtMs, 50) / 1000;
    uTime.value += dt;
    const d0 = state.target - cur;
    if (Math.abs(d0) > 1e-5) {
      cur += d0 * (1 - Math.pow(1 - 0.12, dt * 60));
      const rot = -cur * TWO_PI;
      ring.rotation.y = rot;
      for (const c of cards) {
        const d = Math.atan2(Math.sin(c.a + rot), Math.cos(c.a + rot));
        const k = Math.max(0, 1 - Math.abs(d) / step);
        const s = 1 + 0.14 * k * k;
        c.card.scale.set(s, s, 1);
        c.card.position.y = 0.12 * k * k;
      }
      dirty = true;
    }
    petals.rotation.y += dt * 0.03;
    // Anillo quieto: solo se mueven los pétalos (lentos) => basta con 30 fps.
    odd = !odd;
    if (dirty || odd) { renderer.render(scene, camera); dirty = false; }
    if (!visible && ++idle > 2) stop();
  }
  function start() { if (!running) { running = true; idle = 0; gsap.ticker.add(tick); } }
  function stop() { running = false; gsap.ticker.remove(tick); }
  function wake() { dirty = true; if (visible) start(); } // fuera de pantalla no se dibuja nada
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(mount);

  // Compila los shaders antes de que la sección se vea (no en mitad del scroll).
  function precompile() { (renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera))).catch(() => {}); }
  precompile();

  const api = { wake, get rotation() { return ring.rotation.y; } };
  mount.ring = api; // lectura para la prueba automatizada
  mount.dataset.ready = '1';
  return api;
}

function radial(size, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  stops.forEach((s, i) => grad.addColorStop(i / (stops.length - 1), s));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

// Tarjeta pre-renderizada (fondo desenfocado + foto contain + esquinas + borde), ver tools/cards.py.
async function loadCard(p, small) {
  const blob = await (await fetch(`assets/img/productos/card-${p.slug}-${small ? 320 : 576}.webp`)).blob();
  return createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
}
