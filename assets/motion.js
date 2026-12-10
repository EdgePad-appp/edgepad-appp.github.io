(() => {
  // ------------------------------------------------------------------
  // Анімації головної сторінки (/ та /en/). Вступ першого екрана зроблено в CSS (site.css, розділ «motion»),
  // а тут те, що вмикається, коли частина сторінки доходить до екрана, і відповідає на дії людини:
  //  - уздовж ліній над можливостями й кроками встановлення ніби проводять пальцем, як по краю трекпада;
  //  - значки можливостей показують свою дію (на комп'ютері ще раз, коли навести курсор);
  //  - кроки 1, 2, 3 підсвічуються по черзі;
  //  - заголовки проявляються з розмиття, як текст у наших відео;
  //  - ціна падає з $3.99 до $2, потім поруч з'являється стара й перекреслюється (лише поки діє знижка, див. price.js);
  //  - індикатори випливають знизу, як у програмі;
  //  - відповіді в «Частих питаннях» розкриваються й згортаються плавно.
  // Із «Зменшити рух» у системі або в старому браузері нічого з цього не вмикається, і сторінка
  // виглядає так само, як без анімацій. Кожна анімація грає один раз.
  // ------------------------------------------------------------------
  const motionOK = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  if (!motionOK || !('IntersectionObserver' in window) || !Element.prototype.animate) return;
  document.documentElement.classList.add('motion');

  // Поки грає вступ першого екрана, решта чекає, щоб не рухалося все одразу.
  const hero = document.querySelector('.hero');
  const HOLD = hero && hero.getBoundingClientRect().bottom > innerHeight * 0.3 ? 1800 : 0;
  const afterHero = (fn) => {
    const wait = HOLD - performance.now();
    if (wait > 0) setTimeout(fn, wait); else fn();
  };

  const jobs = new Map();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const job = jobs.get(entry.target);
      jobs.delete(entry.target);
      io.unobserve(entry.target);
      if (job) afterHero(() => job(entry.target));
    });
  }, { rootMargin: '0px 0px -12% 0px' });
  const watch = (el, job) => {
    if (!el) return;
    jobs.set(el, job);
    io.observe(el);
  };

  // --- лінії, уздовж яких «проводять пальцем» ---
  // Лінії одного ряду — один рух: наступна загоряється тоді, коли світло дійшло б до її початку.
  const SWIPE_S = 0.9;          // тривалість edge-swipe у site.css
  function swipe(el) {
    const top = el.offsetTop;
    const row = [...el.parentElement.children].filter((c) => Math.abs(c.offsetTop - top) < 4);
    const first = Math.min(...row.map((c) => c.offsetLeft));
    const speed = 1.35 * el.offsetWidth / SWIPE_S;    // px/с: голова світла проходить лінію за 74 % часу
    const delay = (el.offsetLeft - first) / speed;
    el.style.setProperty('--line-delay', delay.toFixed(3) + 's');
    el.classList.add('lit');
    if (el.classList.contains('feature')) playIcon(el, delay * 1000 + 60);
  }
  document.querySelectorAll('.features .feature, .install-list li').forEach((el) => watch(el, swipe));

  // --- значки можливостей ---
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const SWAY = 'cubic-bezier(.45, 0, .25, 1)';
  const nudge = (x) => [{ transform: 'none' }, { transform: `translateX(${x}px)` }, { transform: 'none' }];
  const ICON_MOVES = [
    // яскравість: сонце розгорається, промені розкручуються назовні
    ['.i-sun', [{ transform: 'scale(.55)' }, { transform: 'none' }], { duration: 700, easing: EASE }],
    ['.i-rays', [{ opacity: 0, transform: 'rotate(-90deg) scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 950, delay: 80, easing: EASE }],
    // гучність: хвилі звуку з'являються одна за одною
    ['.i-w1', [{ opacity: 0, transform: 'translateX(-3px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 120, easing: EASE }],
    ['.i-w2', [{ opacity: 0, transform: 'translateX(-3px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 360, easing: EASE }],
    // перемотка: трикутники двічі штовхаються вперед
    ['.i-t1', nudge(2.5), { duration: 380, iterations: 2, easing: SWAY }],
    ['.i-t2', nudge(2.5), { duration: 380, delay: 70, iterations: 2, easing: SWAY }],
    // наступний трек: трикутник доїжджає до риски, вона ледь відступає
    ['.i-tri', [{ transform: 'none' }, { transform: 'translateX(3px)', offset: 0.45 }, { transform: 'none' }], { duration: 560, easing: SWAY }],
    ['.i-skip', [{ transform: 'none' }, { transform: 'none', offset: 0.4 }, { transform: 'translateX(1.5px)', offset: 0.55 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' }],
    // підсвітка клавіатури: світло загоряється зліва направо
    ['.i-r1', [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 100, easing: EASE }],
    ['.i-r2', [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 220, easing: EASE }],
    ['.i-r3', [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 340, easing: EASE }],
    // під вашу руку: край стає ширшим і повертається
    ['.i-al', nudge(-2), { duration: 900, easing: SWAY }],
    ['.i-ar', nudge(2), { duration: 900, easing: SWAY }],
    ['.i-mid', [{ transform: 'none' }, { transform: 'scaleX(1.5)' }, { transform: 'none' }], { duration: 900, easing: SWAY }],
  ];
  const busyUntil = new WeakMap();
  function playIcon(feature, delay) {
    busyUntil.set(feature, performance.now() + delay + 1000);
    ICON_MOVES.forEach(([selector, frames, options]) => {
      feature.querySelectorAll(selector).forEach((el) => {
        el.animate(frames, { ...options, delay: (options.delay || 0) + delay, fill: 'backwards' });
      });
    });
  }
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.features .feature').forEach((feature) => {
      feature.addEventListener('mouseenter', () => {
        if (!feature.classList.contains('lit') || performance.now() < (busyUntil.get(feature) || 0)) return;
        playIcon(feature, 0);
      });
    });
  }

  // --- кроки 1, 2, 3, заголовки, індикатори ---
  document.querySelectorAll('.steps').forEach((list) => watch(list, (el) => el.classList.add('lit')));
  document.querySelectorAll('main h2').forEach((h) => watch(h, (el) => el.classList.add('in')));
  watch(document.querySelector('.hud-shots'), (el) => el.classList.add('in'));

  // --- ціна зі знижкою ---
  // Число падає з $3.99 до $2, потім поруч з'являється стара ціна й перекреслюється (класи
  // .counting → .done, вигляд у site.css). Місце в рядку весь час як для «$2»: його тримає невидима
  // копія, а число, що рахує, намальоване поверх, тож стара ціна й підпис не стрибають.
  // Для читачів екрана й пошуковиків ціна весь час «$2».
  const price = document.querySelector('.price');
  const big = price && price.querySelector('b[data-price]');
  const old = price && price.querySelector('s[data-sale]');
  if (big && old) {
    const finalText = big.textContent.trim();
    const to = parseFloat(finalText.replace(/[^\d.]/g, ''));
    const from = parseFloat(old.textContent.replace(/[^\d.]/g, ''));
    if (from > to) {
      const symbol = finalText.replace(/[\d.,\s]/g, '');
      const label = document.createElement('span');
      label.className = 'sr-only';
      label.textContent = finalText;
      const ghost = document.createElement('span');
      ghost.className = 'price-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.textContent = finalText;
      const shown = document.createElement('span');
      shown.className = 'price-count';
      shown.setAttribute('aria-hidden', 'true');
      const whole = document.createTextNode('');
      const cents = document.createElement('span');
      shown.append(whole, cents);
      const paint = (value) => {
        const [i, d] = value.toFixed(2).split('.');
        whole.data = symbol + i;
        cents.textContent = '.' + d;
      };
      big.replaceChildren(label, ghost, shown);
      paint(from);
      price.classList.add('counting');
      const finish = () => {
        big.textContent = finalText;
        price.classList.replace('counting', 'done');
      };
      watch(price, () => {
        const start = performance.now() + 150;
        const DURATION = 1100;
        const frame = (now) => {
          const t = Math.min(1, Math.max(0, (now - start) / DURATION));
          paint(from + (to - from) * (1 - Math.pow(1 - t, 3)));
          if (t < 1) { requestAnimationFrame(frame); return; }
          // «.00» тане, і поруч з'являється стара ціна
          cents.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease', fill: 'forwards' })
            .finished.then(finish, finish);
        };
        requestAnimationFrame(frame);
      });
    }
  }

  // --- часті питання ---
  document.querySelectorAll('.faq-list details').forEach((details) => {
    const summary = details.querySelector('summary');
    const answer = summary && summary.nextElementSibling;
    if (!answer) return;
    let running = null;
    let closing = false;
    summary.addEventListener('click', (event) => {
      event.preventDefault();
      // висота саме зараз, навіть посеред попередньої анімації
      const from = details.offsetHeight;
      if (running) { running.onfinish = null; running.cancel(); }
      const opening = !details.open || closing;
      closing = !opening;
      details.classList.toggle('is-closing', closing);
      details.style.overflow = 'hidden';
      // кінцева висота: відкрите питання цілком або лише його рядок
      details.open = opening;
      const to = details.offsetHeight;
      details.open = true;          // поки йде анімація, відповідь лишається в розмітці
      const anim = details.animate({ height: [`${from}px`, `${to}px`] }, {
        duration: opening ? 320 : 260,
        easing: 'cubic-bezier(.3, 0, .2, 1)',
        fill: 'forwards',
      });
      if (opening) {
        answer.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }],
          { duration: 300, delay: 60, easing: 'ease-out', fill: 'backwards' });
      }
      anim.onfinish = () => {
        details.open = opening;
        details.classList.remove('is-closing');
        details.style.overflow = '';
        closing = false;
        anim.cancel();              // далі висоту знову задає сам вміст
        running = null;
      };
      running = anim;
    });
  });
})();
