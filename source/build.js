// สร้างไฟล์แอปจากคลังข้อสอบ: ตรวจรูปแบบ, สลับตำแหน่งคำตอบแบบคงที่ (seed), ฝังข้อมูลลง template
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const raw = [...require('./bank_general.js'), ...require('./bank_specific.js')];
const SECS = ['mea','apt','sjt','digi','eng','elec','ckt','calc','tx','mnt','pwr','math','office'];

const errs = [];
const seenQ = new Set();
const counters = {};
const out = [];

function hash(s){ let h = 2166136261; for (const ch of s){ h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed){ return function(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function leadNum(s){
  const m = s.replace(/−/g,'-').match(/^(-?[\d,]+(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const rest = m[2];
  if (rest.startsWith('/') || rest.trim().startsWith(':') || rest.length > 14) return null;
  return parseFloat(m[1].replace(/,/g,''));
}

raw.forEach((r, i) => {
  const [sec, q, choices, exp, opt] = r;
  const where = `#${i} [${sec}] ${String(q).slice(0,40)}`;
  if (!SECS.includes(sec)) errs.push(`${where}: unknown section`);
  if (typeof q !== 'string' || q.length < 5) errs.push(`${where}: bad question`);
  if (!Array.isArray(choices) || choices.length !== 4) errs.push(`${where}: need 4 choices`);
  else if (new Set(choices).size !== 4) errs.push(`${where}: duplicate choices`);
  if (typeof exp !== 'string' || exp.length < 10) errs.push(`${where}: missing explanation`);
  if (seenQ.has(q)) errs.push(`${where}: duplicate question`);
  seenQ.add(q);
  counters[sec] = (counters[sec] || 0) + 1;
  const id = sec + counters[sec];
  // order choices
  let idx = [0,1,2,3];
  const nums = choices.map(leadNum);
  let fixed = 0;
  if (opt && opt.fix) fixed = 1;
  else {
    const R = rng(hash(q + (process.env.SALT || "s39")));
    for (let k = 3; k > 0; k--){ const j = Math.floor(R() * (k + 1)); [idx[k], idx[j]] = [idx[j], idx[k]]; }
  }
  const c = idx.map(k => choices[k]);
  const a = idx.indexOf(0);
  out.push([id, sec, q, c, a, exp, fixed]);
});

if (errs.length){ console.error(errs.join('\n')); process.exit(1); }

const dist = [0,0,0,0]; out.forEach(r => dist[r[4]]++);
console.log('questions:', out.length);
console.log('per section:', SECS.map(s => `${s}:${counters[s]||0}`).join(' '));
console.log('answer position ก/ข/ค/ง:', dist.join(' / '));

const tpl = fs.readFileSync(path.join(dir, 'template.html'), 'utf8');
const json = JSON.stringify(out).replace(/</g, '\\u003c');
const html = tpl.replace('/*__BANK__*/[]', json).replace('__ICON__', fs.existsSync(path.join(dir,'icon.b64')) ? fs.readFileSync(path.join(dir,'icon.b64'),'utf8').trim() : '');
const target = process.argv[2] || path.join(dir, 'single-file.html');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, html);
console.log('wrote', target, (html.length/1024).toFixed(1) + ' KB chars');

// รุ่นติดตั้งได้ (PWA) สำหรับอัปขึ้นเว็บโฮสต์ทั่วไป: ใช้ไฟล์ไอคอนจริง + manifest + service worker
let pwa = html
  .replace(/<link rel="apple-touch-icon" href="data:[^"]*">/, '<link rel="apple-touch-icon" href="apple-touch-icon.png">')
  .replace(/<link rel="icon" href="data:[^"]*">/, '<link rel="icon" href="icon-192.png">\n<link rel="manifest" href="manifest.webmanifest">')
  .replace('อยากเปิดเหมือนแอป:', 'ติดตั้งเป็นแอปแล้วใช้ได้แม้ไม่มีเน็ต:')
  .replace('</body>', `<script>
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
</script>
</body>`);
if (!pwa.includes('rel="manifest"') || !pwa.includes('sw.js')) { console.error('PWA patch failed'); process.exit(1); }
fs.writeFileSync(path.join(dir, '..', 'index.html'), pwa);
console.log('wrote pwa/index.html');
