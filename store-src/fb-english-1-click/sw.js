// FB English — one click on the toolbar icon switches this profile's Facebook account language to English (US).
// The work happens in content.js on the facebook.com tab (with this profile's own Facebook login).
const FB = /^https:\/\/([a-z0-9-]+\.)*facebook\.com\//i;
const badge = (tabId, text, color, title) => {
  try { chrome.action.setBadgeText({ tabId, text }); } catch (e) {}
  try { chrome.action.setBadgeBackgroundColor({ tabId, color }); } catch (e) {}
  if (title) try { chrome.action.setTitle({ tabId, title }); } catch (e) {}
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function send(tabId, msg, tries = 20) {
  for (let i = 0; i < tries; i++) {
    try { return await chrome.tabs.sendMessage(tabId, msg); } catch (e) { await sleep(700); }   // content script not ready yet
  }
  return null;
}

async function run(tab) {
  if (!tab || tab.id == null) return;
  badge(tab.id, '…', '#6b7280', 'Switching Facebook to English…');
  let id = tab.id;
  if (!FB.test(tab.url || '')) {   // not on Facebook: open it here, then switch
    await chrome.tabs.update(id, { url: 'https://www.facebook.com/' });
    await sleep(2500);
  }
  await chrome.storage.local.set({ pending: { tabId: id, at: Date.now() } });
  const r = await send(id, { type: 'fbEnglish' });
  if (!r) { badge(id, '!', '#dc2626', 'Could not reach Facebook in this tab — reload it and click again'); return; }
  if (r.state === 'already') badge(id, '✓', '#16a34a', 'Facebook is already in English');
  else if (r.state === 'switched') badge(id, '✓', '#16a34a', 'Facebook switched to English');
  else if (r.state === 'reloading') badge(id, '…', '#2563eb', 'Switched — reloading Facebook in English');
  else if (r.state === 'manual') badge(id, '?', '#f59e0b', 'Pick "English (US)" in the list Facebook just opened');
  else badge(id, '!', '#dc2626', r.msg || 'Could not switch — try again');
}

chrome.action.onClicked.addListener(tab => { run(tab).catch(e => badge(tab && tab.id, '!', '#dc2626', String(e && e.message || e))); });

// the page reports back after the reload
chrome.runtime.onMessage.addListener((m, sender) => {
  if (m && m.type === 'fbEnglishDone' && sender.tab) badge(sender.tab.id, m.ok ? '✓' : '!', m.ok ? '#16a34a' : '#dc2626', m.ok ? 'Facebook is in English now' : 'Facebook is still not in English — click again');
});
