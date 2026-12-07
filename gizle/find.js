// Ekran görüntüsündeki özel bilgileri bulur (OCR satırları üzerinde kalıp arama)

export const CATS = {
  phone: { label: "Telefon", on: true },
  email: { label: "E-posta", on: true },
  iban: { label: "IBAN", on: true },
  tc: { label: "TC kimlik", on: true },
  card: { label: "Kart no", on: true },
  plate: { label: "Plaka", on: true },
  address: { label: "Adres", on: true },
  name: { label: "İsim", on: true },
  link: { label: "Bağlantı", on: false },
  user: { label: "Kullanıcı adı", on: false },
};

const digitsOf = (s) => s.replace(/\D/g, "");

function luhn(d) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = +d[d.length - 1 - i];
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}
function tcOk(d) {
  if (!/^[1-9]\d{10}$/.test(d)) return false;
  const n = [...d].map(Number);
  const d10 = ((n[0] + n[2] + n[4] + n[6] + n[8]) * 7 - (n[1] + n[3] + n[5] + n[7])) % 10;
  const d11 = n.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return (d10 + 10) % 10 === n[9] && d11 === n[10];
}

// [kategori, kalıp, doğrulama(eşleşen yazı) → true/false]
const RULES = [
  ["email", /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.[a-z]{2,}/giu],
  // OCR "@" işaretini bazen "a" ya da "d" okur
  ["email", /\b[\p{L}\d._%+-]+[@ad](?:gmail|hotmail|outlook|yahoo|icloud|yandex|live|msn|windowslive)\.com(?:\.tr)?\b/giu],
  ["link", /\b(?:https?:\/\/|www\.)\S+/gi],
  ["iban", /\bTR\s?\d{2}(?:[\s.]?[\dO]){18,26}\b/gi, (m) => digitsOf(m.replace(/O/gi, "0")).length >= 20],
  ["card", /\b\d(?:[ -]?\d){12,18}\b/g, (m) => { const d = digitsOf(m); return d.length >= 13 && d.length <= 19 && luhn(d) && !tcOk(d); }],
  ["tc", /\b[1-9](?:\s?\d){10}\b/g, (m) => tcOk(digitsOf(m))],
  ["phone", /(?:\+\s?\d{1,3}[\s.-]?)?\(?0?\s?[2-58]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g,
    (m) => { const n = digitsOf(m).length; return n >= 10 && n <= 13; }],
  ["phone", /\+\d[\d\s().-]{7,16}\d/g, (m) => digitsOf(m).length >= 9],
  ["plate", /\b(?:0[1-9]|[1-7]\d|8[01])\s?[A-Z]{1,3}\s?\d{2,4}\b/g, (m) => !/\bTL\b/.test(m)],
  ["user", /(?:^|\s)@[\p{L}\d._]{3,}/gu],
];

const ADDRESS = /(?:^|[\s,])(?:mah(?:alles[iı])?\.?|mh\.|sok(?:ak|ağı)?\.?|sk\.|cad(?:de|desi)?\.?|cd\.|bulvar[ıi]?|blv\.|apt\.?|apartman[ıi]?|site(?:si)?|daire|kat\s?:?\s?\d|no\s?[:.]\s?\d+|posta kodu|(?:\/|-)\s?(?:istanbul|ankara|izmir|bursa|antalya))(?=$|[\s,.:/\d])/iu;
const NAME_LABEL = /^(.*?\b(?:ad\s*soyad[ıi]?|adı\s*soyadı|isim|alıcı(?:\s*adı)?|gönderen(?:\s*adı)?|hesap sahibi|sayın|müşteri(?:\s*adı)?|ad[ıi]?\s*:|soyad[ıi]?)\s*:?\s*)(.+)$/iu;

/**
 * lines: [[{t, box:[x0,y0,x1,y1]}, …], …]
 * Dönen: [{ cat, box }] — kutular görsel ölçeğinde
 */
export function findSensitive(lines) {
  const out = [];
  let prevAddr = null;   // bir önceki satır adresse, devam satırı (ilçe/il) da kapatılır
  for (const words of lines) {
    const lb = union(words.map((w) => w.box));
    if (prevAddr && lb[1] - prevAddr[3] < (prevAddr[3] - prevAddr[1]) * 0.9 && words.length <= 4) {
      out.push({ cat: "address", box: lb });
      prevAddr = null;
      continue;
    }
    prevAddr = null;
    let text = "";
    const pos = words.map((w) => { const s = text.length ? text.length + 1 : 0; text += (text.length ? " " : "") + w.t; return [s, text.length]; });
    const pick = (cat, ms, me) => {
      const sel = words.filter((w, i) => pos[i][0] < me && pos[i][1] > ms);
      if (sel.length) out.push({ cat, box: union(sel.map((w) => w.box)) });
    };
    const taken = [];
    for (const [cat, re, ok] of RULES) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        let s = m.index, e = s + m[0].length;
        if (m[0].startsWith(" ")) s++;
        if (ok && !ok(m[0])) continue;
        if (taken.some(([a, b]) => s < b && e > a)) continue;  // aynı yer başka türle zaten bulundu
        taken.push([s, e]);
        pick(cat, s, e);
      }
    }
    if (ADDRESS.test(text)) { pick("address", 0, text.length); prevAddr = lb; }
    const nm = text.match(NAME_LABEL);
    if (nm && /\p{L}{2,}/u.test(nm[2])) pick("name", nm[1].length, text.length);
  }
  return out;
}

export function union(boxes) {
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}
