// Builds the Nexa / Pilot Extension Store from the folders in store-src/ and signs the list.
// Each store-src/<slug>/ is one extension (its manifest.json and files). Optional store-src/<slug>/_store/:
//   info.json  { "description": "...", "whatsNew": "...", "browsers": ["nexa","pilot"], "required": false }
//   *.png / *.jpg  screenshots shown in the store
// Output: store/catalog.json (signed with the STORE_SIGN_KEY secret), store/<slug>-<version>.json bundles and screenshots.
// Entries made with the Key Maker page (not in store-src) are kept as they are.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = process.cwd(), SRC = path.join(ROOT, 'store-src'), OUT = path.join(ROOT, 'store');
const KEY = process.env.STORE_SIGN_KEY;
if (!KEY) { console.error('::error::The STORE_SIGN_KEY secret is missing (Settings > Secrets and variables > Actions)'); process.exit(1); }
const PUBLIC = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA8yFcnTQ/6+1BTSHqvAzutZEy2HxhEDHuliWk6xWK6wU=\n-----END PUBLIC KEY-----';
const priv = crypto.createPrivateKey(KEY.replace(/\\n/g, '\n'));
const pubCheck = process.env.STORE_PUBLIC_PEM || PUBLIC;   // tests may use their own key
if (crypto.createPublicKey(priv).export({ type: 'spki', format: 'pem' }).trim() !== crypto.createPublicKey(pubCheck).export({ type: 'spki', format: 'pem' }).trim()) {
  console.error('::error::STORE_SIGN_KEY is not the private key the browsers trust'); process.exit(1);
}
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
  const p = path.join(d, e.name);
  if (e.name.startsWith('.') || e.name === '_store') return [];
  return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});
const extIdFromKey = k => [...sha(Buffer.from(k, 'base64')).slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');

fs.mkdirSync(OUT, { recursive: true });
let cat = { extensions: [] };
try {
  const signed = JSON.parse(fs.readFileSync(path.join(OUT, 'catalog.json'), 'utf8'));
  if (crypto.verify(null, Buffer.from(signed.p), crypto.createPublicKey(pubCheck), Buffer.from(signed.s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'))) cat = JSON.parse(signed.p);
  else console.log('Existing catalog.json is not validly signed — starting a new list');
} catch (e) { console.log('No catalog yet'); }
cat.extensions = cat.extensions || [];

const slugs = fs.existsSync(SRC) ? fs.readdirSync(SRC, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name) : [];
let changed = false;
// extensions that came from store-src earlier but whose folder is gone: take them out of the store
for (const e of cat.extensions.filter(x => x.src === 'repo' && !slugs.includes(x.slug))) { cat.extensions = cat.extensions.filter(x => x !== e); changed = true; console.log('Removed', e.slug); }

for (const slug of slugs) {
  const dir = path.join(SRC, slug);
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) { console.log('skip', slug, '(no manifest.json)'); continue; }
  const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  if (!m.key) { console.error(`::error::${slug}/manifest.json needs a "key" (keeps the extension ID the same in every profile)`); process.exit(1); }
  const info = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, '_store', 'info.json'), 'utf8')); } catch { return {}; } })();
  const files = walk(dir).sort();
  const bundle = { files: {} };
  for (const rel of files) bundle.files[rel] = fs.readFileSync(path.join(dir, rel)).toString('base64');
  const text = JSON.stringify(bundle), hash = sha(text);
  const old = cat.extensions.find(e => e.slug === slug);
  const meta = { description: info.description || m.description || '', whatsNew: info.whatsNew || '', browsers: info.browsers || ['nexa', 'pilot'], required: !!info.required };
  if (old && old.sha256 === hash && JSON.stringify(meta) === JSON.stringify({ description: old.description, whatsNew: old.whatsNew, browsers: old.browsers, required: old.required })) { console.log('unchanged', slug); continue; }
  if (old && old.sha256 !== hash && cmp(m.version, old.version) <= 0) { console.error(`::error::${slug}: files changed but version ${m.version} is not higher than ${old.version} — raise "version" in manifest.json`); process.exit(1); }
  const bname = `${slug}-${m.version}.json`;
  fs.writeFileSync(path.join(OUT, bname), text);
  const shotsDir = path.join(dir, '_store');
  const shots = fs.existsSync(shotsDir) ? fs.readdirSync(shotsDir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).sort() : [];
  const shotNames = shots.map((f, i) => { const n = `${slug}-${m.version}-${i + 1}${path.extname(f).toLowerCase()}`; fs.copyFileSync(path.join(shotsDir, f), path.join(OUT, n)); return n; });
  const icons = m.icons || {}; const best = Object.keys(icons).sort((a, b) => b - a)[0];
  const iconFile = best && path.join(dir, icons[best]);
  const icon = iconFile && fs.existsSync(iconFile) ? 'data:image/png;base64,' + fs.readFileSync(iconFile).toString('base64') : '';
  const entry = { slug, extId: extIdFromKey(m.key), manifestKey: m.key, name: m.name, version: m.version, ...meta, icon, screenshots: shotNames, bundle: bname, sha256: hash, size: text.length, updated: new Date().toISOString(), src: 'repo' };
  if (old) Object.assign(old, entry); else cat.extensions.unshift(entry);
  changed = true; console.log(old ? 'updated' : 'added', slug, m.version);
}
if (!changed) { console.log('Nothing to publish'); process.exit(0); }
cat.updated = new Date().toISOString();
const p = JSON.stringify(cat);
fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify({ p, s: b64u(crypto.sign(null, Buffer.from(p), priv)) }));
console.log('catalog.json signed,', cat.extensions.length, 'extensions');
