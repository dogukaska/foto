import { $, download } from "/gunluk/common.js?v=1";
import { baseName, decode, makeCanvas } from "../lib/image.js?v=4";

const hex = rgb => "#" + rgb.map(n => n.toString(16).padStart(2, "0")).join("").toUpperCase();
let sequence = 0;
let palette = [];

function dominantColors(pixels) {
  // Nearby RGB values share a bin. Alpha weights the contribution of soft edges.
  const bins = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    if (!alpha) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
    const bin = bins.get(key) ?? { weight: 0, r: 0, g: 0, b: 0 };
    bin.weight += alpha;
    bin.r += r * alpha;
    bin.g += g * alpha;
    bin.b += b * alpha;
    bins.set(key, bin);
  }
  const colors = [];
  for (const bin of [...bins.values()].sort((a, b) => b.weight - a.weight)) {
    const rgb = [bin.r, bin.g, bin.b].map(n => Math.round(n / bin.weight));
    const near = colors.some(other => Math.hypot(...rgb.map((n, i) => n - other[i])) < 36);
    if (!near) colors.push(rgb);
    if (colors.length === 6) break;
  }
  return colors.map(hex);
}

function luminance(color) {
  const [r, g, b] = color.slice(1).match(/../g).map(pair => {
    const s = parseInt(pair, 16) / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

function updateContrast() {
  const ink = $("ink").value, paper = $("paper").value;
  $("sample").style.color = ink;
  $("sample").style.backgroundColor = paper;
  $("ink-code").textContent = ink.toUpperCase();
  $("paper-code").textContent = paper.toUpperCase();
  const [dark, light] = [luminance(ink), luminance(paper)].sort((a, b) => a - b);
  const ratio = (light + .05) / (dark + .05);
  const result = ratio >= 4.5 ? "Normal ve büyük metinde AA eşiğini karşılıyor."
    : ratio >= 3 ? "Yalnızca büyük metinde AA eşiğini karşılıyor." : "AA eşiğinin altında.";
  $("contrast").textContent = ratio.toLocaleString("tr-TR", { maximumFractionDigits: 3 }) + ":1 · " + result;
}

for (const id of ["ink", "paper"]) $(id).addEventListener("input", updateContrast);
updateContrast();

$("image").addEventListener("change", async () => {
  const file = $("image").files[0];
  const request = ++sequence;
  palette = [];
  $("swatches").replaceChildren();
  $("result").hidden = true;
  $("status").textContent = file ? "Fotoğraf okunuyor…" : "";
  if (!file) return;
  let bitmap;
  try {
    const image = await decode(file);
    bitmap = image.bitmap;
    if (request !== sequence) return;
    const scale = Math.min(1, 200 / Math.max(image.width, image.height));
    const canvas = makeCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    palette = dominantColors(context.getImageData(0, 0, canvas.width, canvas.height).data);
    if (!palette.length) throw Error("Görsel bütünüyle saydam. Başka bir fotoğraf seç.");
    for (const color of palette) {
      const button = document.createElement("button");
      button.type = "button";
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.style.backgroundColor = color;
      button.append(chip, color);
      button.addEventListener("click", () => {
        $($("target").value).value = color;
        updateContrast();
      });
      $("swatches").append(button);
    }
    $("result").hidden = false;
    $("status").textContent = palette.length + " baskın renk bulundu.";
  } catch (error) {
    if (request === sequence) $("status").textContent = error.message || "Fotoğraf açılamadı.";
  } finally { bitmap?.close?.(); }
});

$("save").addEventListener("click", () => {
  const blob = new Blob([palette.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
  download(blob, baseName($("image").files[0].name) + "-renkler.txt");
});
