(() => {
  if (location.origin !== 'https://zaymozay-sys.github.io' || window.top !== window) return;
  const arena = location.pathname.startsWith('/first-among-equals/');
  if (!arena && !location.pathname.startsWith('/world-in-pieces/')) return;
  if (location.search || !window.HTMLDialogElement) return;
  const domain = arena ? 'wiparena.ru' : 'wipgame.ru';
  const key = 'migration-notice-1-' + domain;
  try { if (localStorage.getItem(key)) return; } catch {}
  const box = document.createElement('dialog');
  box.setAttribute('aria-label', 'Переезд игры');
  box.style.cssText = 'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(92vw,420px);max-height:86dvh;overflow:auto;border:1px solid #be9958;border-radius:16px;padding:22px;background:#17212b;color:#fff3da;font:16px/1.45 system-ui;text-align:center';
  box.innerHTML = `<strong style="font:24px Georgia;color:#ffdb95">Игра переехала на ${domain}</strong>
  <p>Если у вас есть герой, завершите бой и скачайте сохранение в этом браузере. На новом сайте загрузите его через ${arena ? 'настройки до создания героя' : 'Ратушу'}.</p>
  <a style="display:block;background:#efd092;color:#211c14;padding:12px;border-radius:8px" href="/world-in-pieces/transfer.html#${arena?'psr':'hm'}" target="_blank" rel="noopener">Перенести героя</a>
  <a style="display:block;padding:12px;color:#ffe8ae" href="https://${domain}/" target="_blank" rel="noopener">Открыть новый сайт</a>
  <button type="button" style="position:static;width:100%;height:auto;padding:12px;font:inherit;color:white;background:#304253;border:0;border-radius:8px">Продолжить здесь</button>`;
  box.querySelector('button').onclick = () => box.close();
  box.onclose = () => {
    try { localStorage.setItem(key, '1'); } catch {}
    box.remove();
  };
  document.body.append(box);
  box.showModal();
})();
