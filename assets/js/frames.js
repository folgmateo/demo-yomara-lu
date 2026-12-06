// Secuencia de imágenes dibujada en <canvas> (cover-fit). Carga progresiva:
// primer frame, luego cada 8º, cada 4º, cada 2º y el resto; muestra el frame cargado más cercano.
export class FrameSeq {
  constructor(canvas, count, src, maxDpr) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.count = count;
    this.src = src;
    this.maxDpr = maxDpr;
    this.want = 0;
    this.drawn = -1;
    this.gen = 0;
    this.started = false;
    this.imgs = new Array(count);
    this.firstReady = new Promise((r) => (this._first = r));
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  order() {
    const seen = new Set(), out = [];
    for (const step of [this.count, 8, 4, 2, 1]) {
      for (let i = 0; i < this.count; i += step) if (!seen.has(i)) { seen.add(i); out.push(i); }
    }
    return out;
  }

  load() {
    if (this.started) return;
    this.started = true;
    const gen = this.gen, queue = this.order();
    let active = 0;
    const pump = () => {
      while (active < 4 && queue.length && gen === this.gen) {
        const i = queue.shift();
        const img = new Image();
        img.decoding = 'async';
        img.src = this.src(i);
        active++;
        img.decode().then(() => {
          if (gen !== this.gen) return;
          this.imgs[i] = img;
          if (i === 0) this._first();
          this.draw();
        }).catch(() => {}).finally(() => { active--; pump(); });
      }
    };
    pump();
  }

  // Cambio de orientación: otro juego de frames.
  reset() {
    this.gen++;
    this.imgs = new Array(this.count);
    this.drawn = -1;
    this.started = false;
    this.load();
  }

  show(f) {
    const i = Math.max(0, Math.min(this.count - 1, Math.round(f)));
    if (i === this.want) return;
    this.want = i;
    this.draw();
  }

  nearest() {
    for (let d = 0; d < this.count; d++) {
      if (this.imgs[this.want - d]) return this.want - d;
      if (this.imgs[this.want + d]) return this.want + d;
    }
    return -1;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const w = Math.round(this.canvas.clientWidth * dpr), h = Math.round(this.canvas.clientHeight * dpr);
    if (!w || !h || (w === this.canvas.width && h === this.canvas.height)) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.drawn = -1;
    this.draw();
  }

  draw() {
    const i = this.nearest();
    if (i < 0 || i === this.drawn || !this.canvas.width) return;
    const img = this.imgs[i], cw = this.canvas.width, ch = this.canvas.height;
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    this.ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
    this.drawn = i;
    this.canvas.classList.add('is-on');
  }
}
