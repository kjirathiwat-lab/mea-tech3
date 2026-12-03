// สร้างไฟล์แอปจากคลังข้อสอบ: ตรวจรูปแบบ, ล็อกรหัสข้อ (ids.json), สลับตำแหน่งคำตอบแบบคงที่, ฝังข้อมูลลง template
// รูปแบบต่อข้อ: [หมวด, โจทย์, [ถูก, ผิด, ผิด, ผิด], แนวคิด, {ctx: 'ข้อมูลที่ต้องอ่านก่อน', fix: 1}]
const fs = require('fs');
const path = require('path');
const dir = __dirname;

// ลำดับไฟล์ = ลำดับข้อภายในหมวด (ไฟล์ที่ยังไม่มีจะถูกข้าม)
const FILES = ['bank_general.js', 'bank_specific.js', 'bank_apt.js', 'bank_logic.js', 'bank_eng.js', 'bank_set1.js', 'bank_set2.js', 'bank_office.js'];
const SECS = ['mea','apt','ser','cond','table','reason','sjt','digi','eng','elec','ckt','calc','tx','mnt','pwr','set1','set2','math','office'];

const raw = [];
FILES.forEach(f => { const p = path.join(dir, f); if (fs.existsSync(p)) raw.push(...require(p)); });

const idPath = path.join(dir, 'ids.json');
const idMap = fs.existsSync(idPath) ? JSON.parse(fs.readFileSync(idPath, 'utf8')) : {};
const usedIds = new Set();
const maxNum = {};
Object.values(idMap).forEach(id => { const m = id.match(/^([a-z]+)(\d+)$/); if (m) maxNum[m[1]] = Math.max(maxNum[m[1]] || 0, +m[2]); });

const errs = [];
const seenQ = new Set();
const counts = {};
const out = [];
const CTX = [];
const ctxIndex = new Map();

function hash(s){ let h = 2166136261; for (const ch of s){ h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed){ return function(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

raw.forEach((r, i) => {
  const [sec, q, choices, exp, opt = {}] = r;
  const where = `#${i} [${sec}] ${String(q).slice(0, 50)}`;
  if (!SECS.includes(sec)) errs.push(`${where}: unknown section`);
  if (typeof q !== 'string' || q.length < 3) errs.push(`${where}: bad question`);
  if (!Array.isArray(choices) || choices.length !== 4) errs.push(`${where}: need 4 choices`);
  else if (new Set(choices.map(c => String(c).trim())).size !== 4) errs.push(`${where}: duplicate choices`);
  if (typeof exp !== 'string' || exp.length < 10) errs.push(`${where}: missing explanation`);
  const key = (opt.ctx || '') + '§' + q;
  if (seenQ.has(key)) errs.push(`${where}: duplicate question`);
  seenQ.add(key);
  counts[sec] = (counts[sec] || 0) + 1;

  // รหัสข้อคงที่: ข้อเดิมใช้รหัสเดิม ข้อใหม่ได้รหัสต่อท้าย
  const mapKey = opt.ctx ? key : q;
  let id = opt.id || idMap[mapKey];
  if (!id){ maxNum[sec] = (maxNum[sec] || 0) + 1; id = sec + maxNum[sec]; idMap[mapKey] = id; }
  if (usedIds.has(id)) errs.push(`${where}: id clash ${id}`);
  usedIds.add(id);

  let idx = [0, 1, 2, 3], fixed = 0;
  if (opt.ans != null){
    // ตัวเลือกมาตรฐานเรียงตายตัว (เช่น ชุดข้อสรุป 1–4) คำตอบระบุด้วย ans
    if (!(opt.ans >= 0 && opt.ans <= 3)) errs.push(`${where}: bad ans`);
    fixed = 1; idx = [0, 1, 2, 3];
  }
  else if (opt.fix) fixed = 1;
  else {
    const R = rng(hash(q + (opt.ctx || '') + 's39'));
    for (let k = 3; k > 0; k--){ const j = Math.floor(R() * (k + 1)); [idx[k], idx[j]] = [idx[j], idx[k]]; }
  }
  let ci = -1;
  if (opt.ctx){ if (!ctxIndex.has(opt.ctx)){ ctxIndex.set(opt.ctx, CTX.length); CTX.push(opt.ctx); } ci = ctxIndex.get(opt.ctx); }
  out.push([id, sec, q, idx.map(k => choices[k]), opt.ans != null ? opt.ans : idx.indexOf(0), exp, fixed, ci]);
});

if (errs.length){ console.error(errs.join('\n')); process.exit(1); }

const dist = [0, 0, 0, 0]; out.forEach(r => dist[r[4]]++);
console.log('questions:', out.length);
console.log('per section:', SECS.map(s => `${s}:${counts[s] || 0}`).join(' '));
console.log('answer position ก/ข/ค/ง:', dist.join(' / '));
fs.writeFileSync(idPath, JSON.stringify(idMap));

const tpl = fs.readFileSync(path.join(dir, 'template.html'), 'utf8');
const json = JSON.stringify(out).replace(/</g, '\\u003c');
const ctxJson = JSON.stringify(CTX).replace(/</g, '\\u003c');
const icon = fs.existsSync(path.join(dir, 'icon.b64')) ? fs.readFileSync(path.join(dir, 'icon.b64'), 'utf8').trim() : '';
const html = tpl.replace('/*__BANK__*/[]', json).replace('/*__CTX__*/[]', ctxJson).replace(/__ICON__/g, icon);
const single = process.argv[2] || path.join(dir, 'single-file.html');
fs.writeFileSync(single, html);
console.log('wrote', single, (html.length / 1024).toFixed(1) + ' KB chars');

// รุ่นติดตั้งได้ (PWA): ใช้ไฟล์ไอคอนจริง + manifest + service worker
const pwa = html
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
console.log('wrote ../index.html');
