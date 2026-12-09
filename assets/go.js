// Сторінки-переходи (/buy/, /en/buy/, /tt/, /ig/, /threads/, /yt/, /reddit/).
// Cloudflare Web Analytics рахує перегляд такої сторінки, і за мить людину перекидає далі:
//   <html data-to="адреса" data-delay="мілісекунди">
// Так без cookies видно, скільки людей натиснули «Купити» і з якого каналу прийшли.
(function () {
  var root = document.documentElement;
  var to = root.getAttribute('data-to');
  if (!to) return;
  var delay = Number(root.getAttribute('data-delay')) || 700;
  window.addEventListener('load', function () {
    setTimeout(function () { location.replace(to); }, delay);
  });
})();
