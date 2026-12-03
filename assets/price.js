(() => {
  // ------------------------------------------------------------------
  // Ціна EdgePad на всіх сторінках сайту: обидві головні та обидві інструкції.
  // Зараз діє знижка: $2 замість $3.99 до кінця 31 грудня 2026 за київським часом.
  // У HTML уже написана ціна зі знижкою, тож до кінця знижки скрипт нічого не змінює.
  // Після неї він ставить звичайну ціну в усі [data-price] і прибирає все з [data-sale].
  //
  // 1 січня 2027 також треба (скрипт цього не зробить):
  //  - змінити ціну продукту в Creem на $3.99 (Products → EdgePad);
  //  - у JSON-LD index.html, en/index.html та обох інструкцій поставити "price": "3.99"
  //    і прибрати priceValidUntil та згадки про знижку з FAQ;
  //  - прибрати з HTML елементи з data-sale і поставити $3.99 у [data-price];
  //  - оновити ціну в llms.txt.
  const PRICE = {
    sale: '$2',
    regular: '$3.99',
    saleEnds: '2027-01-01T00:00:00+02:00',
  };
  // ------------------------------------------------------------------

  if (Date.now() < Date.parse(PRICE.saleEnds)) return;
  document.querySelectorAll('[data-sale]').forEach((el) => el.remove());
  document.querySelectorAll('[data-price]').forEach((el) => { el.textContent = PRICE.regular; });
})();
