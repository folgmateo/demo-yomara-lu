// Anillo 360° de productos reales (Three.js). Render bajo demanda desde gsap.ticker.
export function createRing(THREE, { mount, items, small, state, gsap }) {
  const N = items.length;
  const FOG = 0x1f3329;
  const renderer = new THREE.WebGLRenderer({ antialias: !small, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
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
  scene.add(floor);

  // Degradado para el reflejo (fuerte junto a la base de la tarjeta).
  const fadeTex = new THREE.CanvasTexture(linear(8, 128, 'rgb(0,0,0)', 'rgb(150,150,150)'));

  const ring = new THREE.Group();
  scene.add(ring);
  const geo = new THREE.PlaneGeometry(W, Hc);
  const cards = items.map((p, i) => {
    const a = (i / N) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = a;
    const mat = new THREE.MeshBasicMaterial({ color: 0x2e4b3c, transparent: true });
    const card = new THREE.Mesh(geo, mat);
    card.position.z = R;
    const refl = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2e4b3c, transparent: true, opacity: 0.32, alphaMap: fadeTex, side: THREE.DoubleSide, depthWrite: false }));
    refl.scale.y = -1;
    refl.position.y = -Hc - 0.06;
    card.add(refl);
    pivot.add(card);
    ring.add(pivot);
    loadCard(p, small).then((cv) => {
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      for (const m of [mat, refl.material]) { m.map = tex; m.color.set(0xffffff); m.needsUpdate = true; }
      wake();
    }).catch(() => {});
    return { card, a };
  });

  // Pétalos de loto flotando (pocos en móvil).
  const P = small ? 22 : 70;
  const pos = new Float32Array(P * 3), speed = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    const ang = Math.random() * Math.PI * 2, rad = 1 + Math.random() * (R + 2.5);
    pos[i * 3] = Math.cos(ang) * rad;
    pos[i * 3 + 1] = -Hc / 2 + Math.random() * (Hc + 2.2);
    pos[i * 3 + 2] = Math.sin(ang) * rad;
    speed[i] = 0.05 + Math.random() * 0.12;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const petals = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: small ? 0.09 : 0.075, map: new THREE.CanvasTexture(radial(64, ['rgba(255,220,236,1)', 'rgba(242,166,203,.6)', 'rgba(242,166,203,0)'])),
    transparent: true, depthWrite: false, opacity: 0.9,
  }));
  scene.add(petals);

  let visible = false, running = false, cur = state.target, idle = 0;
  function resize() {
    const w = mount.clientWidth, h = mount.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  }
  new ResizeObserver(resize).observe(mount);
  resize();

  // Bucle: solo con la sección en pantalla y la pestaña visible (gsap.ticker se detiene en pestañas ocultas).
  const TWO_PI = Math.PI * 2, step = TWO_PI / N;
  function tick(time, dtMs) {
    const dt = Math.min(dtMs, 50) / 1000;
    cur += (state.target - cur) * (1 - Math.pow(1 - 0.12, dt * 60));
    const rot = -cur * TWO_PI;
    ring.rotation.y = rot;
    for (const c of cards) {
      let d = Math.atan2(Math.sin(c.a + rot), Math.cos(c.a + rot));
      const k = Math.max(0, 1 - Math.abs(d) / step);
      const s = 1 + 0.14 * k * k;
      c.card.scale.set(s, s, 1);
      c.card.position.y = 0.12 * k * k;
    }
    const y = pGeo.attributes.position.array;
    for (let i = 0; i < P; i++) {
      y[i * 3 + 1] += speed[i] * dt;
      if (y[i * 3 + 1] > Hc / 2 + 2.2) y[i * 3 + 1] = -Hc / 2;
    }
    pGeo.attributes.position.needsUpdate = true;
    petals.rotation.y += dt * 0.03;
    renderer.render(scene, camera);
    if (!visible && ++idle > 2) stop();
  }
  function start() { if (!running) { running = true; idle = 0; gsap.ticker.add(tick); } }
  function stop() { running = false; gsap.ticker.remove(tick); }
  function wake() { if (visible) start(); else if (!running) renderer.render(scene, camera); }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(mount);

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

function linear(w, h, top, bottom) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  return c;
}

// Tarjeta: foto real a "contain" sobre su propia versión desenfocada, esquinas redondeadas.
async function loadCard(p, small) {
  const img = new Image();
  img.decoding = 'async';
  img.src = `assets/img/productos/${p.slug}-${small ? 400 : 720}.webp`;
  await img.decode();
  const W = small ? 320 : 576, H = Math.round(W * 1.25), r = W * 0.06;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.beginPath();
  g.roundRect ? g.roundRect(0, 0, W, H, r) : g.rect(0, 0, W, H);
  g.clip();
  g.fillStyle = '#2E4B3C';
  g.fillRect(0, 0, W, H);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  let s = Math.max(W / iw, H / ih);
  g.filter = 'blur(16px) brightness(.75)';
  g.drawImage(img, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
  g.filter = 'none';
  s = Math.min(W / iw, H / ih);
  g.drawImage(img, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
  g.strokeStyle = 'rgba(251,246,242,.55)';
  g.lineWidth = 3;
  g.stroke();
  return c;
}
