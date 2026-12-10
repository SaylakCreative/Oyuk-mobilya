/* Olcu plani: masa buyudukce sandalyelerin arkasinda kalan yer hesaplanir.
   Degerler temsilidir; gercek katalogda dogrulanmis olculer kullanilmali. */
(() => {
  const form = document.querySelector('.js-plan');
  if (!form) return;
  const svg = document.querySelector('.js-plan-svg');
  const CHAIR_ZONE = 55;                       // oturulan sandalyenin masadan tasan payi (cm)
  const f = (n) => form.elements[n];
  const NS = 'http://www.w3.org/2000/svg';
  let changed = 'boy';

  const el = (tag, attrs, parent = svg) => {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    parent.appendChild(node);
    return node;
  };
  const text = (x, y, value, cls, extra = {}) => {
    el('text', { x, y, class: cls, 'text-anchor': 'middle', 'dominant-baseline': 'middle', ...extra }).textContent = value;
  };

  // olcu cizgisi ve etiketi
  function dim(x1, y1, x2, y2, label, hot) {
    const g = el('g', { class: hot ? 'dim is-hot' : 'dim' });
    el('line', { x1, y1, x2, y2 }, g);
    const vert = x1 === x2;
    [[x1, y1], [x2, y2]].forEach(([x, y]) => el('line', vert ? { x1: x - 6, y1: y, x2: x + 6, y2: y } : { x1: x, y1: y - 6, x2: x, y2: y + 6 }, g));
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const w = label.length * 8.4 + 10;
    el('rect', { x: mx - w / 2, y: my - 10, width: w, height: 20, class: 'tag' }, g);
    el('text', { x: mx, y: my + 1, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, g).textContent = label;
  }

  function chair(x, y, rot) {
    const g = el('g', { class: 'chair', transform: `translate(${x} ${y}) rotate(${rot})` });
    el('rect', { x: -22, y: -8, width: 44, height: 42, rx: 10 }, g);
    el('rect', { x: -23, y: 32, width: 46, height: 8, rx: 4, class: 'back' }, g);
  }

  const verdict = (cm) => (cm >= 60 ? ['rahat', 'Arkadan rahatça geçilir'] : cm >= 35 ? ['dar', 'Yan dönerek geçilir'] : ['yok', 'Arkadan geçiş kalmıyor']);

  function draw() {
    const L = +f('boy').value, W = +f('en').value, RL = +f('odaBoy').value, RW = +f('odaEn').value;
    const seats = +new FormData(form).get('kisi');
    const along = seats >= 6 ? (seats - 2) / 2 : 2;     // uzun kenar basina sandalye
    const ends = seats >= 6 ? 1 : 0;                    // kisa kenarlar
    const clearLong = Math.round((RW - W) / 2 - CHAIR_ZONE);
    const clearShort = Math.round((RL - L) / 2 - (ends ? CHAIR_ZONE : 0));
    const behind = Math.max(0, ends ? Math.min(clearLong, clearShort) : clearLong);
    const perSeat = Math.round(L / along);

    form.querySelectorAll('output').forEach((o) => { o.textContent = `${f(o.dataset.for).value} cm`; o.classList.toggle('is-hot', o.dataset.for === changed); });

    svg.textContent = '';
    const pad = 46;
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${RL + pad * 2} ${RW + pad * 2}`);
    el('rect', { x: 0, y: 0, width: RL, height: RW, class: 'room' });
    const tx = (RL - L) / 2, ty = (RW - W) / 2;
    el('rect', { x: tx - (ends ? CHAIR_ZONE : 0), y: ty - CHAIR_ZONE, width: L + (ends ? CHAIR_ZONE * 2 : 0), height: W + CHAIR_ZONE * 2, class: 'zone', rx: 8 });
    for (let i = 0; i < along; i += 1) {
      const x = tx + (L / along) * (i + 0.5);
      chair(x, ty - 14, 180);
      chair(x, ty + W + 14, 0);
    }
    if (ends) { chair(tx - 14, RW / 2, 90); chair(tx + L + 14, RW / 2, -90); }
    el('rect', { x: tx, y: ty, width: L, height: W, rx: 6, class: changed === 'boy' || changed === 'en' ? 'table is-hot' : 'table' });

    dim(tx, RW / 2, tx + L, RW / 2, `${L}`, changed === 'boy');
    dim(tx + L * 0.2, ty, tx + L * 0.2, ty + W, `${W}`, changed === 'en');
    if (clearLong > 0) dim(RL / 2, ty + W + CHAIR_ZONE, RL / 2, RW, `${clearLong}`, true);
    if (ends && clearShort > 0) dim(tx + L + CHAIR_ZONE, RW / 2, RL, RW / 2, `${clearShort}`, true);
    text(RL / 2, -22, `${RL} cm`, 'room-label');
    text(-22, RW / 2, `${RW} cm`, 'room-label', { transform: `rotate(-90 -22 ${RW / 2})` });

    const [state, sentence] = verdict(behind);
    document.querySelector('.js-clear').textContent = behind;
    const v = document.querySelector('.js-verdict');
    v.textContent = sentence;
    v.dataset.state = state;
    document.querySelector('.js-seat').textContent = `Kişi başı ${perSeat} cm masa kenarı`;

    const summary = `Masa ${L} × ${W} cm, ${seats} kişi. Oda ${RL} × ${RW} cm. Sandalye arkasında ${behind} cm.`;
    document.querySelectorAll('.js-summary').forEach((n) => { n.textContent = summary; });
    document.querySelector('.js-eposta').href = `mailto:merhaba@oyuk.example?subject=${encodeURIComponent('Teklif talebi')}&body=${encodeURIComponent(summary)}`;
  }

  form.addEventListener('input', (e) => { changed = e.target.name; draw(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  draw();

  // Teklif penceresi
  const dialog = document.querySelector('.js-teklif');
  document.querySelectorAll('.js-teklif-ac').forEach((b) => b.addEventListener('click', () => { dialog.querySelector('.js-durum').textContent = ''; dialog.showModal(); }));
  dialog.querySelector('.js-kapat').addEventListener('click', () => dialog.close());
  dialog.querySelector('.js-kopyala').addEventListener('click', async () => {
    const note = dialog.querySelector('.js-durum');
    try {
      await navigator.clipboard.writeText(dialog.querySelector('.js-summary').textContent);
      note.textContent = 'Ölçü özeti kopyalandı.';
    } catch {
      note.textContent = 'Kopyalanamadı; metni seçip kopyalayabilirsin.';
    }
  });
  document.querySelector('.js-top').addEventListener('click', () => scrollTo({ top: 0, behavior: 'auto' }));
})();
