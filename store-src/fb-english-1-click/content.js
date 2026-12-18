// FB English — runs on facebook.com pages of this profile.
(() => {
  const FLAG = 'fbEnglishCheck';
  const isEnglish = () => /^en\b/i.test(document.documentElement.lang || '');
  const uid = () => (document.cookie.match(/(?:^|;\s*)c_user=(\d+)/) || [])[1] || '';
  function dtsg() {
    const i = document.querySelector('input[name="fb_dtsg"]');
    if (i && i.value) return i.value;
    const html = document.documentElement.innerHTML;
    for (const re of [/"DTSGInitialData",\[\],\{"token":"([^"]+)"/, /"dtsg":\{"token":"([^"]+)"/, /\["DTSGInitData",\[\],\{"token":"([^"]+)"/, /name="fb_dtsg" value="([^"]+)"/]) {
      const m = html.match(re); if (m) return m[1];
    }
    return '';
  }
  function toast(text, ok) {
    const d = document.createElement('div');
    d.textContent = text;
    d.style.cssText = `position:fixed;z-index:2147483647;left:50%;top:18px;transform:translateX(-50%);background:${ok ? '#16a34a' : '#1f2937'};color:#fff;font:600 14px/1.3 Segoe UI,system-ui,sans-serif;padding:11px 18px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:90vw;text-align:center`;
    document.documentElement.appendChild(d);
    setTimeout(() => d.remove(), 6000);
  }
  function setCookieLocale() {   // logged-out pages (the login page) follow this cookie
    document.cookie = 'locale=en_US; domain=.facebook.com; path=/; max-age=31536000; secure; samesite=lax';
  }

  async function saveLocale() {
    const token = dtsg();
    if (!token) return false;
    const body = new URLSearchParams({ loc: 'en_US', href: location.href, index: '0', ref: 'www_card_selector_fbcomet', ls_ref: 'unknown', should_redirect: 'false', fb_dtsg: token, __user: uid(), __a: '1' });
    try {
      const r = await fetch('/intl/ajax/save_locale/', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
      if (!r.ok) return false;
      const t = await r.text();
      return !/"error":\s*[1-9]/.test(t);
    } catch (e) { return false; }
  }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || m.type !== 'fbEnglish') return;
    (async () => {
      if (isEnglish() && uid()) { toast('✓ Facebook is already in English', true); return reply({ state: 'already' }); }
      setCookieLocale();
      if (!uid()) {   // not logged in: the login page switches by the cookie
        sessionStorage.setItem(FLAG, '1'); location.reload();
        return reply({ state: 'reloading' });
      }
      toast('Switching Facebook to English…');
      if (await saveLocale()) {
        sessionStorage.setItem(FLAG, '1');
        setTimeout(() => location.reload(), 400);
        return reply({ state: 'reloading' });
      }
      // Facebook refused the quick way: open its language setting and point at English
      sessionStorage.setItem(FLAG, 'manual');
      location.href = 'https://www.facebook.com/settings/?tab=language';
      return reply({ state: 'manual' });
    })();
    return true;
  });

  // after the reload: report back and show the result
  const f = sessionStorage.getItem(FLAG);
  if (f) {
    setTimeout(() => {
      const ok = isEnglish();
      if (f === 'manual' && !ok) {
        toast('Pick "English (US)" in Facebook\'s language list below · নিচের তালিকা থেকে "English (US)" বেছে নাও');
        return;   // keep the flag: the result is checked after the choice
      }
      sessionStorage.removeItem(FLAG);
      toast(ok ? '✓ Facebook is in English now' : 'Facebook is still not in English — click the EN button again', ok);
      try { chrome.runtime.sendMessage({ type: 'fbEnglishDone', ok }); } catch (e) {}
    }, 1500);
  }
})();
