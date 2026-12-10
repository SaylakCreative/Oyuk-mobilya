/* Kamera: sayfa kaydirmasi, genis bir sahne uzerinde gezen bir kameraya cevrilir.
   Her .p-section sahnede (--x, --y) konumunda durur; kamera --cam-x / --cam-y ile ilerler.
   data-x / data-y : sahnedeki konum (ekran birimi)
   data-over="id"  : onceki bolumun ustune biner, kamera hareket etmez
   data-step       : o durakta sirayla oynayan adim, --progress 0..1 alir (data-length: ekran boyu)
   data-pan        : bolum ekrandan uzunsa asagi dogru kaydirilir (--pan-progress) */
(() => {
  const root = document.querySelector('.js-scenes');
  const stage = root && root.querySelector('.p-scenes__stage');
  // yan tutulan telefon gibi cok alcak ekranlarda ve hareket azaltmada duz akis kalir
  const alcak = matchMedia('(max-height: 500px)');
  alcak.addEventListener('change', () => location.reload());
  if (!stage || alcak.matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const MOVE = 1.1;       // iki durak arasi kaydirma (ekran boyu)
  const MIN_END = 0.8;    // son durakta bekleme
  const TENSION = 0.5;    // egri gerginligi
  const FOLLOW = 0.22;    // ilk yumusatma
  const SETTLE = 0.06;    // ikinci yumusatma

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== undefined ? Number(v) : d);

  const scenes = [];
  let nextY = 0;
  stage.querySelectorAll('[data-section]').forEach((el) => {
    const prev = scenes[scenes.length - 1];
    const over = el.dataset.over ? scenes.find((s) => s.el.dataset.section === el.dataset.over) : null;
    const panels = el.querySelectorAll(':scope > section').length || 1;
    const x = num(el.dataset.x, (over || prev)?.x ?? 0);
    const y = num(el.dataset.y, over ? over.y : nextY);
    const steps = [...el.querySelectorAll('[data-step]')].map((s) => ({ el: s, length: num(s.dataset.length, 1), start: 0, on: null }));
    scenes.push({
      el, x, y, panels, steps,
      stepTotal: steps.reduce((t, s) => t + s.length, 0),
      move: num(el.dataset.move, over ? 0 : MOVE),
      panTarget: el.hasAttribute('data-pan') ? el.querySelector(':scope > section') : null,
      pan: 0, panStart: 0, start: 0, end: 0, on: null,
    });
    if (!over) nextY = y + panels;
    el.style.setProperty('--x', x);
    el.style.setProperty('--y', y);
  });

  let stops = [];
  let total = 0;

  function plan() {
    stops = [];
    scenes.forEach((s) => {
      s.start = null;
      for (let i = 0; i < s.panels; i += 1) {
        const last = i === s.panels - 1;
        stops.push({
          s, last, x: s.x, y: s.y + i,
          move: stops.length ? s.move : 0,
          hold: last ? Math.max(s.stepTotal, s.pan) : 0,
        });
      }
    });
    const end = stops[stops.length - 1];
    end.hold = Math.max(end.hold, MIN_END);

    let at = 0;
    stops.forEach((p) => {
      p.moveStart = at; at += p.move;
      p.holdStart = at; at += p.hold;
      p.holdEnd = at;
      if (p.s.start === null) p.s.start = p.moveStart;
      p.s.end = p.holdEnd;
      if (!p.last) return;
      p.s.panStart = p.holdStart;
      let t = p.holdStart;
      p.s.steps.forEach((st) => { st.start = t; t += st.length; });
    });
    total = at;

    // rest: bu durakta bir sonraki harekete kadar beklenen kaydirma (0 = durmadan gecer)
    let mark = at;
    for (let i = stops.length - 1; i >= 0; i -= 1) {
      stops[i].rest = mark - stops[i].holdStart;
      if (stops[i].move > 0) mark = stops[i].moveStart;
    }
  }

  const mirror = (a, b) => ({ x: 2 * a.x - b.x, y: 2 * a.y - b.y });

  function hermite(a, b, before, after, t) {
    const t2 = t * t, t3 = t2 * t;
    const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2;
    const axis = (k) => h1 * a[k] + h3 * b[k] + h2 * TENSION * (b[k] - before[k]) + h4 * TENSION * (after[k] - a[k]);
    return { x: axis('x'), y: axis('y') };
  }

  // kameranin bekledigi uc yumusar, durmadan gectigi uc hizini korur
  function ease(t, restIn, restOut) {
    if (restIn && restOut) return t * t * t * (t * (t * 6 - 15) + 10);
    if (restIn) return t * t * (2 - t);
    if (restOut) return t + t * t * (1 - t);
    return t;
  }

  function camera(pos) {
    if (pos <= stops[0].holdEnd) return stops[0];
    for (let i = 1; i < stops.length; i += 1) {
      const b = stops[i];
      if (pos >= b.holdEnd) continue;
      if (pos >= b.holdStart) return b;
      const a = stops[i - 1];
      const raw = b.move > 0 ? clamp((pos - b.moveStart) / b.move, 0, 1) : 1;
      const t = ease(raw, a.rest > 0, b.rest > 0 && !(b.s.pan > 0));
      const before = a.rest > 0 ? mirror(a, b) : stops[i - 2] || mirror(a, b);
      const after = b.rest > 0 ? mirror(b, a) : stops[i + 1] || mirror(b, a);
      // eksen degismiyorsa o eksende tasma olmasin
      const lock = (p) => ({ x: a.x === b.x ? b.x : p.x, y: a.y === b.y ? b.y : p.y });
      return hermite(a, b, lock(before), lock(after), t);
    }
    return stops[stops.length - 1];
  }

  // uzun bolumde cikisa dogru hafif yavaslama
  function softEnd(v, span) {
    const k = span > 0 ? Math.min(0.25 / span, 1) : 0;
    if (k <= 0) return v;
    const m = 1 / (1 - k / 2);
    if (v <= 1 - k) return m * v;
    const r = (1 - v) / k;
    return 1 - (m * k * r * r) / 2;
  }

  const setP = (el, name, pos, start, span, shape) => {
    const v = span > 0 ? clamp((pos - start) / span, 0, 1) : 1;
    el.style.setProperty(name, (shape ? shape(v, span) : v).toFixed(4));
  };

  function paint(pos) {
    const c = camera(pos);
    const cx = Number(c.x.toFixed(4)), cy = Number(c.y.toFixed(4));
    root.style.setProperty('--cam-x', cx);
    root.style.setProperty('--cam-y', cy);
    const html = document.documentElement.style;
    html.setProperty('--route-progress', clamp(pos / total, 0, 1).toFixed(4));
    html.setProperty('--route-position', pos.toFixed(4));
    html.setProperty('--route-remaining', Math.max(total - pos, 0).toFixed(4));

    scenes.forEach((s) => {
      const near = cx < s.x + 1 && cx + 1 > s.x && cy < s.y + s.panels && cy + 1 > s.y;
      if (near) {
        setP(s.el, '--progress', pos, s.start, s.end - s.start);
        if (s.panTarget) setP(s.el, '--pan-progress', pos, s.panStart, s.pan, softEnd);
        s.steps.forEach((st, i) => {
          setP(st.el, '--progress', pos, st.start, st.length);
          const isLast = i === s.steps.length - 1;
          const on = pos >= st.start && (isLast || pos < st.start + st.length);
          if (on !== st.on) { st.on = on; st.el.classList.toggle('is-active', on); }
        });
      }
      if (near !== s.on) { s.on = near; s.el.classList.toggle('is-active', near); }
    });
  }

  function measure() {
    const w = stage.clientWidth, h = stage.clientHeight;
    root.style.setProperty('--screen-w', `${w}px`);
    root.style.setProperty('--screen-h', `${h}px`);
    scenes.forEach((s) => {
      if (!s.panTarget) return;
      const extra = Math.max(s.panTarget.scrollHeight - h, 0);
      s.pan = h > 0 ? extra / h : 0;
      s.el.style.setProperty('--pan', `${extra}px`);
      s.el.style.setProperty('--pan-screens', s.pan.toFixed(4));
    });
    plan();
    root.style.height = `${h * (1 + total)}px`;
  }

  const target = () => {
    const room = root.offsetHeight - stage.clientHeight;
    return room <= 0 ? null : clamp(-root.getBoundingClientRect().top / room, 0, 1) * total;
  };

  let first = null, second = null, running = false, last = 0;
  const mix = (a, b, f, dt) => a + (b - a) * (1 - (1 - f) ** (Math.min(dt, 66) / 16.67));

  function frame(now) {
    const t = target();
    if (t === null) { running = false; return; }
    if (second === null) { first = t; second = t; } else {
      const dt = Math.max(now - last, 0);
      first = mix(first, t, FOLLOW, dt);
      second = mix(second, first, SETTLE, dt);
    }
    last = now;
    const done = Math.abs(t - first) < 5e-4 && Math.abs(first - second) < 5e-4;
    if (done) { first = t; second = t; }
    paint(second);
    if (done) { running = false; return; }
    requestAnimationFrame(frame);
  }

  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  root.classList.add('is-camera');
  measure();
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); });
  const ro = new ResizeObserver(() => { measure(); wake(); });
  scenes.forEach((s) => s.panTarget && ro.observe(s.panTarget));
  wake();

  window.oyukKamera = {
    // bir bolume (varsa adimina) kaydir
    goTo(id) {
      const s = scenes.find((x) => x.el.dataset.section === id);
      if (!s) return;
      const stop = stops.find((p) => p.s === s && p.last);
      const lastStep = s.steps[s.steps.length - 1];
      const pos = lastStep ? lastStep.start + lastStep.length * 0.5 : stop.holdStart;
      const room = root.offsetHeight - stage.clientHeight;
      scrollTo({ top: root.offsetTop + (pos / total) * room, behavior: 'auto' });
    },
  };
})();
