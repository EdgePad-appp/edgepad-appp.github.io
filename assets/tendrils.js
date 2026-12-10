(() => {
  // ------------------------------------------------------------------
  // Нитки біля кнопок «Купити» і «Завантажити». Коли курсор миші або трекпада підходить до елемента
  // з атрибутом data-tendrils ближче ніж на REACH пікселів, із найближчого краю кнопки плавно
  // виростають тонкі нитки її кольору, тягнуться до курсора й тримають його, поки він поруч.
  // Якщо відвести курсор далі ніж на LET_GO, нитки натягуються, відпускають його і втягуються назад;
  // так само, коли курсор наводять на саму кнопку. Курсор тримає лише одна кнопка, найближча.
  //
  // Швидкодія. На телефонах і планшетах без миші ефект нічого не робить (у дотику немає курсора),
  // з увімкненим «Зменшити рух» теж. Кадри малюються лише поки нитки видно, на окремому <canvas>
  // навколо кнопки, який не перехоплює кліків і звільняє пам'ять, щойно ниток немає. Фізика
  // рахується рівними кроками до 1/120 с, тож рух однаково плавний на екранах 60, 120 і 144 Гц;
  // якщо комп'ютер не встигає, ниток у пучку стає менше.
  // ------------------------------------------------------------------
  const elements = [...document.querySelectorAll('[data-tendrils]')];
  if (!elements.length || !window.requestAnimationFrame) return;
  const reduceMotion = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const REACH = 130;            // курсор ближче до краю кнопки: нитки тягнуться до нього
  const LET_GO = 400;           // зачепивши курсор, нитки тягнуться за ним аж до цієї відстані, далі відпускають
  const SPREAD = 44;            // половина ширини основи пучка вздовж краю кнопки
  const MARGIN = LET_GO + 70;   // запас полотна навколо кнопки
  const SEGMENTS = 18;          // ланок у кожній нитці
  const STEP = 1 / 120;         // найбільший крок фізики, с
  const ITERATIONS = 6;         // уточнень довжини ланок за крок
  const GRAVITY = 480;          // px/с², нитки трохи провисають
  const WRITHE = 420;           // px/с², ледь помітне ворушіння
  const FOLLOW = 0.016;         // с, кінці ниток м'яко наздоганяють курсор, без ривків від миші

  const units = elements.map((el) => ({
    el, visible: true, b: null, q: null, bunches: [],
    canvas: null, ctx: null, w: 0, h: 0, dpr: 0, left: 0, top: 0, rgb: null, radius: -1,
  }));
  let count = 14;               // ниток у пучку; 8 на повільному комп'ютері
  let slow = 0;
  let px = 0;
  let py = 0;
  let hx = 0;
  let hy = 0;
  let pointer = false;
  let running = false;
  let last = 0;
  let clock = 0;

  // Міряємо лише кнопки, біля яких зараз екран.
  if ('IntersectionObserver' in window) {
    const watcher = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const u = units.find((x) => x.el === entry.target);
        if (u) u.visible = entry.isIntersecting;
      }
    }, { rootMargin: `${MARGIN}px` });
    for (const u of units) { u.visible = false; watcher.observe(u.el); }
  }

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const easeInOut = (g) => (g < 0.5 ? 4 * g * g * g : 1 - Math.pow(2 - 2 * g, 3) / 2);
  const allowed = () => pointer && !reduceMotion.matches;

  // Колір ниток: фон самої кнопки; якщо він прозорий або темний, то акцент сайту.
  function colourOf(el) {
    const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (m && m.length >= 3 && (m.length < 4 || +m[3] > 0.5)) {
      const [r, g, b] = m.map(Number);
      if (0.2126 * r + 0.7152 * g + 0.0722 * b > 60) return [r, g, b];
    }
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').match(/[\d.]+/g);
    return accent && accent.length >= 3 ? accent.map(Number) : [228, 206, 168];
  }

  function box(u) {
    const r = u.el.getBoundingClientRect();
    if (u.radius < 0) u.radius = parseFloat(getComputedStyle(u.el).borderTopLeftRadius) || 0;
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: Math.min(u.radius, r.width / 2, r.height / 2) };
  }

  // Найближча до (qx, qy) точка контуру кнопки (прямокутник із заокругленими кутами),
  // зовнішня нормаль у ній і відстань до контуру (≤ 0, коли точка на кнопці).
  function nearest(b, qx, qy) {
    const ix = Math.min(Math.max(qx, b.x + b.r), b.x + b.w - b.r);
    const iy = Math.min(Math.max(qy, b.y + b.r), b.y + b.h - b.r);
    const dx = qx - ix;
    const dy = qy - iy;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) return { x: ix, y: b.y, nx: 0, ny: -1, dist: -b.r };
    const nx = dx / d;
    const ny = dy / d;
    return { x: ix + nx * b.r, y: iy + ny * b.r, nx, ny, dist: d - b.r };
  }

  // Корінь нитки: точка контуру за `along` пікселів уздовж краю від точки q, на 3 px усередині кнопки
  // (усе, що всередині, обрізається в draw, тож нитка виходить рівно з краю).
  // Повертається відносно лівого верхнього кута кнопки, щоб під час прокрутки корінь ішов разом із нею.
  function rootFor(b, q, along) {
    const a = nearest(b, q.x - q.ny * along, q.y + q.nx * along);
    return { x: a.x - a.nx * 3 - b.x, y: a.y - a.ny * 3 - b.y };
  }

  function outline(ctx, b) {
    const { x, y, w, h, r } = b;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function makeBunch(b, q) {
    const strands = [];
    for (let i = 0; i < count; i++) {
      // корені розкидані вздовж краю нерівно, гущі посередині, як у живого пучка
      const f = (i / (count - 1)) * 2 - 1;
      const along = SPREAD * Math.max(-1, Math.min(1, f * (0.75 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.3));
      // приблизно кожна третя нитка тонка, як волосинка; решта звичайні, трохи різної товщини
      const hair = Math.random() < 0.35;
      const root = rootFor(b, q, along);
      const x = b.x + root.x;
      const y = b.y + root.y;
      const pts = [];
      for (let k = 0; k <= SEGMENTS; k++) {
        const jx = x + (Math.random() - 0.5) * 0.02;
        const jy = y + (Math.random() - 0.5) * 0.02;
        pts.push({ x: jx, y: jy, ox: jx, oy: jy });
      }
      const angle = Math.random() * Math.PI * 2;
      const spot = Math.sqrt(Math.random());
      strands.push({
        along,
        root,
        pts,
        // кінці ниток чіпляються за тіло стрілки курсора, трохи нижче й правіше від її вістря
        tip: { x: 4 + Math.cos(angle) * 5 * spot, y: 8 + Math.sin(angle) * 7 * spot },
        ax: x, ay: y, tx: x, ty: y,   // де були корінь і кінець наприкінці минулого кадру
        len: 0,
        slack: 1.03 + Math.random() * 0.13,
        delay: Math.random() * 0.16 + Math.abs(f) * 0.06,
        grow: 0.55 + Math.random() * 0.15,
        phase: Math.random() * Math.PI * 2,
        speed: 2.2 + Math.random() * 1.4,
        base: hair ? 1.4 + Math.random() * 0.6 : 2.6 + Math.random() * 1.4,
        end: hair ? 0.45 + Math.random() * 0.2 : 0.7 + Math.random() * 0.4,
        shade: [1, 1, 0.86, 0.72][Math.floor(Math.random() * 4)],
        dead: false,
        frozen: null,                 // форма нитки в мить, коли її відпустили
        relT: 0,
        relDur: 0,
        relDelay: Math.random() * 0.06,
      });
    }
    strands.sort((a, c) => a.shade - c.shade);
    return { strands, holding: true, quick: false, alive: true, t: 0, h0: STEP };
  }

  function stepBunch(b, bunch, q, dt) {
    bunch.t += dt;
    const n = SEGMENTS;
    const steps = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / steps;
    const h0 = bunch.h0;
    const damp = Math.pow(0.94, h * 60);
    // що далі курсор, то туже натягнуті нитки: біля межі LET_GO вони прямі, а тоді відпускають
    const tension = bunch.holding && q ? clamp01((q.dist - 60) / (LET_GO - 60)) : 0;
    const writhe = WRITHE * (1 - 0.7 * tension);
    const slide = 1 - Math.exp(-dt * 8);
    let alive = false;
    for (const s of bunch.strands) {
      if (s.dead) continue;
      // поки нитки тримають курсор, їхні корені повзуть уздовж краю до найближчого до нього місця
      if (bunch.holding && q && q.dist > 0) {
        const want = rootFor(b, q, s.along);
        s.root.x += (want.x - s.root.x) * slide;
        s.root.y += (want.y - s.root.y) * slide;
      }
      const ax = b.x + s.root.x;
      const ay = b.y + s.root.y;
      const pts = s.pts;
      let tx = pts[n].x;
      let ty = pts[n].y;
      if (bunch.holding) {
        const e = easeInOut(clamp01((bunch.t - s.delay) / s.grow));
        const cx = hx + s.tip.x;
        const cy = hy + s.tip.y;
        const dx = cx - ax;
        const dy = cy - ay;
        const dl = Math.hypot(dx, dy) || 1;
        const wave = Math.sin(bunch.t * 9 + s.phase) * 8 * e * (1 - e);
        tx = ax + dx * e - (dy / dl) * wave;
        ty = ay + dy * e + (dx / dl) * wave;
        const want = Math.hypot(tx - ax, ty - ay) * (1 + (s.slack - 1) * (1 - tension));
        s.len += (want - s.len) * (1 - Math.exp(-dt * 14));
      } else {
        // Нитку відпустили: вона не падає й не розгойдується, а змотується назад у кнопку
        // по тій самій лінії, де була, і зникає на її краю. Тож за межі, які нитка вже займала,
        // вона не виходить.
        if (!s.frozen) {
          const fx = new Float32Array(n + 1);
          const fy = new Float32Array(n + 1);
          for (let i = 0; i <= n; i++) { fx[i] = pts[i].x - pts[0].x; fy[i] = pts[i].y - pts[0].y; }
          s.frozen = { fx, fy };
          s.relDur = bunch.quick ? 0.22 : 0.4;
        }
        s.relT += dt;
        if (s.relT >= s.relDelay + s.relDur) s.dead = true;
        else alive = true;
        continue;
      }
      alive = true;

      const ex = tx - ax;
      const ey = ty - ay;
      const el = Math.hypot(ex, ey) || 1;
      const sx = -ey / el;
      const sy = ex / el;
      const seg = s.len / n;
      const root = pts[0];
      const tip = pts[n];
      for (let step = 1; step <= steps; step++) {
        const f = step / steps;
        const ratio = step === 1 ? h / h0 : 1;
        const time = clock - dt + h * step;
        // корінь і кінець рухаються між кадрами рівномірно, а не стрибком
        const rx = s.ax + (ax - s.ax) * f;
        const ry = s.ay + (ay - s.ay) * f;
        root.ox = root.x; root.oy = root.y; root.x = rx; root.y = ry;
        if (bunch.holding) {
          tip.ox = tip.x; tip.oy = tip.y;
          tip.x = s.tx + (tx - s.tx) * f;
          tip.y = s.ty + (ty - s.ty) * f;
        }
        for (let i = 1; i <= n; i++) {
          if (i === n && bunch.holding) continue;
          const p = pts[i];
          const vx = (p.x - p.ox) * ratio * damp;
          const vy = (p.y - p.oy) * ratio * damp;
          p.ox = p.x;
          p.oy = p.y;
          const w = Math.sin(time * s.speed + s.phase + i * 0.5) * writhe * Math.sin((Math.PI * i) / n);
          p.x += vx + sx * w * h * h;
          p.y += vy + (GRAVITY + sy * w) * h * h;
        }
        const tipX = tip.x;
        const tipY = tip.y;
        for (let it = 0; it < ITERATIONS; it++) {
          for (let i = 0; i < n; i++) {
            const p = pts[i];
            const r = pts[i + 1];
            const dx = r.x - p.x;
            const dy = r.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d < 1e-6) continue;
            const diff = (d - seg) / d;
            const fixedA = i === 0;
            const fixedB = i + 1 === n && bunch.holding;
            if (fixedA && fixedB) continue;
            if (fixedA) { r.x -= dx * diff; r.y -= dy * diff; }
            else if (fixedB) { p.x += dx * diff; p.y += dy * diff; }
            else {
              p.x += dx * diff * 0.5; p.y += dy * diff * 0.5;
              r.x -= dx * diff * 0.5; r.y -= dy * diff * 0.5;
            }
          }
          root.x = rx; root.y = ry;
          if (bunch.holding) { tip.x = tipX; tip.y = tipY; }
        }
      }
      s.ax = ax; s.ay = ay;
      s.tx = tip.x; s.ty = tip.y;
    }
    bunch.h0 = h;
    return alive;
  }

  function show(u, b) {
    if (!u.canvas) {
      u.canvas = document.createElement('canvas');
      u.canvas.setAttribute('aria-hidden', 'true');
      u.canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:20;pointer-events:none;will-change:transform;display:none';
      document.body.appendChild(u.canvas);
      u.ctx = u.canvas.getContext('2d');
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.ceil(b.w + MARGIN * 2);
    const h = Math.ceil(b.h + MARGIN * 2);
    if (w !== u.w || h !== u.h || dpr !== u.dpr) {
      u.w = w; u.h = h; u.dpr = dpr;
      u.canvas.width = Math.round(w * dpr);
      u.canvas.height = Math.round(h * dpr);
      u.canvas.style.width = `${w}px`;
      u.canvas.style.height = `${h}px`;
    }
    u.left = Math.round(b.x - MARGIN);
    u.top = Math.round(b.y - MARGIN);
    u.canvas.style.transform = `translate(${u.left}px, ${u.top}px)`;
    u.canvas.style.display = 'block';
  }

  // Ниток немає: ховаємо полотно і віддаємо його пам'ять.
  function hide(u) {
    if (!u.canvas || !u.w) return;
    u.canvas.style.display = 'none';
    u.canvas.width = 0;
    u.canvas.height = 0;
    u.w = 0;
    u.h = 0;
  }

  // Нитка малюється однією заливкою: гладка середня лінія, по обидва боки від неї
  // ширина, що тоншає від кореня до кінця. Коротка нитка (щойно виросла або змотується) тонша.
  const LINE = SEGMENTS * 2 + 2;
  const lineX = new Float32Array(SEGMENTS + 1);
  const lineY = new Float32Array(SEGMENTS + 1);
  const cx = new Float32Array(LINE);
  const cy = new Float32Array(LINE);
  const nx = new Float32Array(LINE);
  const ny = new Float32Array(LINE);
  const hw = new Float32Array(LINE);

  // Згладжує ламану lineX/lineY (метод Чайкіна) у cx/cy; повертає кількість точок.
  function smoothLine() {
    const n = SEGMENTS;
    let m = 0;
    cx[m] = lineX[0]; cy[m] = lineY[0]; m++;
    for (let i = 0; i < n; i++) {
      cx[m] = lineX[i] * 0.75 + lineX[i + 1] * 0.25; cy[m] = lineY[i] * 0.75 + lineY[i + 1] * 0.25; m++;
      cx[m] = lineX[i] * 0.25 + lineX[i + 1] * 0.75; cy[m] = lineY[i] * 0.25 + lineY[i + 1] * 0.75; m++;
    }
    cx[m] = lineX[n]; cy[m] = lineY[n]; m++;
    return m;
  }

  function lineLength(m) {
    let sum = 0;
    for (let i = 1; i < m; i++) sum += Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1]);
    return sum;
  }

  // Лишає від лінії cx/cy перші `keep` пікселів від кореня; повертає нову кількість точок.
  function cutLine(m, keep) {
    let run = 0;
    for (let i = 1; i < m; i++) {
      const d = Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1]);
      if (run + d >= keep) {
        const t = d > 0 ? (keep - run) / d : 0;
        cx[i] = cx[i - 1] + (cx[i] - cx[i - 1]) * t;
        cy[i] = cy[i - 1] + (cy[i] - cy[i - 1]) * t;
        return i + 1;
      }
      run += d;
    }
    return m;
  }

  function fillRibbon(ctx, m, base, end, thin) {
    if (m < 2) return;
    let lx = 0;
    let ly = -1;
    for (let i = 0; i < m; i++) {
      const a = i > 0 ? i - 1 : 0;
      const c = i < m - 1 ? i + 1 : m - 1;
      let tx = cx[c] - cx[a];
      let ty = cy[c] - cy[a];
      const l = Math.hypot(tx, ty);
      if (l > 1e-4) { tx /= l; ty /= l; lx = tx; ly = ty; } else { tx = lx; ty = ly; }
      nx[i] = -ty;
      ny[i] = tx;
      hw[i] = (base + (end - base) * Math.sqrt(i / (m - 1))) * 0.5 * thin;
    }
    ctx.beginPath();
    ctx.moveTo(cx[0] + nx[0] * hw[0], cy[0] + ny[0] * hw[0]);
    for (let i = 1; i < m - 1; i++) {
      const x1 = cx[i] + nx[i] * hw[i];
      const y1 = cy[i] + ny[i] * hw[i];
      const x2 = cx[i + 1] + nx[i + 1] * hw[i + 1];
      const y2 = cy[i + 1] + ny[i + 1] * hw[i + 1];
      ctx.quadraticCurveTo(x1, y1, (x1 + x2) / 2, (y1 + y2) / 2);
    }
    const e = m - 1;
    const turn = Math.atan2(ny[e], nx[e]);
    ctx.lineTo(cx[e] + nx[e] * hw[e], cy[e] + ny[e] * hw[e]);
    ctx.arc(cx[e], cy[e], hw[e], turn, turn - Math.PI, true);
    for (let i = m - 2; i > 0; i--) {
      const x1 = cx[i] - nx[i] * hw[i];
      const y1 = cy[i] - ny[i] * hw[i];
      const x2 = cx[i - 1] - nx[i - 1] * hw[i - 1];
      const y2 = cy[i - 1] - ny[i - 1] * hw[i - 1];
      ctx.quadraticCurveTo(x1, y1, (x1 + x2) / 2, (y1 + y2) / 2);
    }
    ctx.lineTo(cx[0] - nx[0] * hw[0], cy[0] - ny[0] * hw[0]);
    ctx.closePath();
    ctx.fill();
  }

  function drawStrand(ctx, s, b) {
    const n = SEGMENTS;
    if (!s.frozen) {
      for (let i = 0; i <= n; i++) { lineX[i] = s.pts[i].x; lineY[i] = s.pts[i].y; }
      fillRibbon(ctx, smoothLine(), s.base, s.end, Math.min(1, 0.2 + s.len / 45));
      return;
    }
    // відпущена нитка: застигла форма від кореня (він іде разом із кнопкою під час прокрутки),
    // з якої видно все коротшу частину, доки кінець не сховається в кнопку
    const ox = b.x + s.root.x;
    const oy = b.y + s.root.y;
    for (let i = 0; i <= n; i++) { lineX[i] = ox + s.frozen.fx[i]; lineY[i] = oy + s.frozen.fy[i]; }
    let m = smoothLine();
    const keep = lineLength(m) * (1 - easeInOut(clamp01((s.relT - s.relDelay) / s.relDur)));
    if (keep < 0.5) return;
    m = cutLine(m, keep);
    fillRibbon(ctx, m, s.base, s.end, Math.min(1, 0.2 + keep / 45));
  }

  function draw(u, b) {
    const ctx = u.ctx;
    ctx.setTransform(u.dpr, 0, 0, u.dpr, 0, 0);
    ctx.clearRect(0, 0, u.w, u.h);
    ctx.translate(-u.left, -u.top);
    ctx.save();
    // нитки ніколи не лягають на саму кнопку: її форма вирізана з області малювання
    ctx.beginPath();
    ctx.rect(u.left, u.top, u.w, u.h);
    outline(ctx, b);
    ctx.clip('evenodd');
    const c = u.rgb;
    for (const bunch of u.bunches) {
      for (const s of bunch.strands) {
        if (s.dead) continue;
        ctx.fillStyle = `rgb(${Math.round(c[0] * s.shade)}, ${Math.round(c[1] * s.shade)}, ${Math.round(c[2] * s.shade)})`;
        drawStrand(ctx, s, b);
      }
    }
    ctx.restore();
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    clock += dt;
    slow = slow * 0.96 + (dt > 0.03 ? 0.04 : 0);
    if (slow > 0.5) count = 8;
    const follow = 1 - Math.exp(-dt / FOLLOW);
    hx += (px - hx) * follow;
    hy += (py - hy) * follow;

    let holder = null;
    for (const u of units) {
      u.b = null;
      u.q = null;
      if (!u.visible && !u.bunches.length) continue;
      const b = box(u);
      if (!b.w || !b.h) continue;
      u.b = b;
      u.q = pointer ? nearest(b, px, py) : null;
      if (u.bunches.some((x) => x.holding)) holder = u;
    }
    if (holder) {
      const q = holder.q;
      if (!allowed() || !q || q.dist > LET_GO || q.dist <= 0) {
        const bunch = holder.bunches.find((x) => x.holding);
        bunch.holding = false;
        bunch.quick = !!q && q.dist <= 0;   // курсор на кнопці: нитки втягуються швидше
        holder = null;
      }
    }
    if (!holder && allowed()) {
      let best = null;
      for (const u of units) {
        if (u.q && u.q.dist > 6 && u.q.dist < REACH && (!best || u.q.dist < best.q.dist)) best = u;
      }
      if (best) {
        if (!best.rgb) best.rgb = colourOf(best.el);
        best.bunches.push(makeBunch(best.b, best.q));
      }
    }

    let alive = false;
    for (const u of units) {
      if (!u.bunches.length) continue;
      if (!u.b) { u.bunches = []; hide(u); continue; }
      for (const bunch of u.bunches) bunch.alive = stepBunch(u.b, bunch, u.q, dt);
      u.bunches = u.bunches.filter((x) => x.holding || x.alive);
      if (!u.bunches.length) { hide(u); continue; }
      show(u, u.b);
      draw(u, u.b);
      alive = true;
    }
    if (alive) requestAnimationFrame(frame);
    else running = false;
  }

  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    hx = px;
    hy = py;
    requestAnimationFrame(frame);
  }

  function maybeWake() {
    if (running || !allowed()) return;
    for (const u of units) {
      if (!u.visible) continue;
      const r = u.el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (px > r.left - REACH && px < r.right + REACH && py > r.top - REACH && py < r.bottom + REACH) { wake(); return; }
    }
  }

  addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') { pointer = false; return; }   // дотик і стилус курсора не мають
    px = event.clientX;
    py = event.clientY;
    pointer = true;
    maybeWake();
  }, { passive: true });
  addEventListener('scroll', maybeWake, { passive: true });
  document.addEventListener('mouseout', (event) => { if (!event.relatedTarget) pointer = false; });
  addEventListener('blur', () => { pointer = false; });
})();
