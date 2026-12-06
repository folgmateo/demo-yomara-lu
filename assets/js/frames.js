// Secuencia de imágenes dibujada en <canvas> (cover-fit). Carga progresiva:
// primer frame, luego cada 8º, cada 4º, cada 2º y el resto; muestra el frame cargado más cercano.
// Cada frame se decodifica a ImageBitmap ya recortado/escalado al tamaño del canvas (drawImage 1:1),
// en idle y con concurrencia limitada para no meter long tasks durante el scroll.
const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 30);

export class FrameSeq {
  constructor(canvas, count, src, maxDpr, conc = 3) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.count = count;
    this.src = src;
    this.maxDpr = maxDpr;
    this.conc = conc;
    this.want = 0;
    this.drawn = -1;
    this.gen = 0;
    this.raf = 0;
    this.started = false;
    this.bmps = new Array(count);
    this.firstReady = new Promise((r) => (this._first = r));
    const [w, h] = this.measure();
    if (w && h) { canvas.width = w; canvas.height = h; } // el primer aviso del ResizeObserver no fuerza redecodificar
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  order() {
    const seen = new Set(), out = [];
    for (const step of [this.count, 8, 4, 2, 1]) {
      for (let i = 0; i < this.count; i += step) if (!seen.has(i)) { seen.add(i); out.push(i); }
    }
    return out;
  }

  measure() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    return [Math.round(this.canvas.clientWidth * dpr), Math.round(this.canvas.clientHeight * dpr)];
  }

  // Recorte cover + escala hecha por el decodificador: el bitmap sale del tamaño exacto del canvas.
  async decode(blob, w, h) {
    const viaImg = async () => {
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      await img.decode();
      URL.revokeObjectURL(img.src);
      return img;
    };
    if (!window.createImageBitmap) return viaImg();
    let full;
    try { full = await createImageBitmap(blob); } catch { return viaImg(); }
    if (!w || !h) return full;
    const s = Math.max(w / full.width, h / full.height);
    const sw = Math.round(w / s), sh = Math.round(h / s);
    // Nunca agrandar en el bitmap (más memoria sin más detalle): si s>1, drawImage escala el recorte.
    let out;
    try {
      out = await createImageBitmap(full, (full.width - sw) >> 1, (full.height - sh) >> 1, sw, sh,
        s < 1 ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' } : {});
    } catch { return full; } // Safari/iOS puede rechazar resize*: draw() hace cover con el bitmap completo.
    full.close();
    return out;
  }

  load() {
    if (this.started) return;
    this.started = true;
    const gen = this.gen, queue = this.order();
    let active = 0;
    const pump = () => {
      while (active < this.conc && queue.length && gen === this.gen) {
        const i = queue.shift();
        active++;
        const run = () => {
          const [w, h] = this.measure();
          fetch(this.src(i)).then((r) => r.blob()).then((b) => this.decode(b, w, h)).then((bmp) => {
            if (gen !== this.gen) return bmp.close && bmp.close();
            this.bmps[i] = bmp;
            if (i === 0) this._first();
            this.schedule();
          }).catch(() => {}).finally(() => { active--; pump(); });
        };
        i === 0 ? run() : idle(run);
      }
    };
    pump();
  }

  drop() {
    for (const b of this.bmps) b && b.close && b.close();
    this.bmps = new Array(this.count);
    this.drawn = -1;
  }

  // Cambio de orientación (otro juego de frames) o de tamaño: libera y vuelve a decodificar.
  reset() {
    this.gen++;
    this.drop();
    this.started = false;
    this.load();
  }

  show(f) {
    const i = Math.max(0, Math.min(this.count - 1, Math.round(f)));
    if (i === this.want) return;
    this.want = i;
    this.schedule();
  }

  // Varios show() en el mismo frame => un solo dibujo, dentro de rAF.
  schedule() {
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }

  nearest() {
    for (let d = 0; d < this.count; d++) {
      if (this.bmps[this.want - d]) return this.want - d;
      if (this.bmps[this.want + d]) return this.want + d;
    }
    return -1;
  }

  resize() {
    const [w, h] = this.measure();
    if (!w || !h || (w === this.canvas.width && h === this.canvas.height)) return;
    const had = this.canvas.width;
    this.canvas.width = w;
    this.canvas.height = h;
    this.drawn = -1;
    // Bitmaps al tamaño viejo: se redecodifican (solo si ya había carga y el cambio es real).
    if (had && this.started) this.reset();
    this.schedule();
  }

  draw() {
    const i = this.nearest();
    if (i < 0 || i === this.drawn || !this.canvas.width) return;
    const b = this.bmps[i], cw = this.canvas.width, ch = this.canvas.height;
    const bw = b.width || b.naturalWidth, bh = b.height || b.naturalHeight;
    if (bw === cw && bh === ch) this.ctx.drawImage(b, 0, 0);
    else { // bitmap de otro tamaño (fallback o en plena redecodificación): cover
      const s = Math.max(cw / bw, ch / bh), w = bw * s, h = bh * s;
      this.ctx.drawImage(b, (cw - w) / 2, (ch - h) / 2, w, h);
    }
    this.drawn = i;
    this.canvas.classList.add('is-on');
  }
}
