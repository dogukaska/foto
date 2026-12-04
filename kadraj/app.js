import { baseName, decode, download, encode, makeCanvas } from "../lib/image.js?v=3";

const $ = id => document.getElementById(id);
let source, turns = 0, mirrored = false, revision = 0, exporting = false;

function reset() {
  turns = 0;
  mirrored = false;
  $("mirror").setAttribute("aria-pressed", "false");
  $("zoom").value = "1";
  $("x").value = $("y").value = "50";
  $("preset").value = "original";
  $("width").value = source.width;
  $("height").value = source.height;
}

function frame() {
  const width = turns % 2 ? source.height : source.width;
  const height = turns % 2 ? source.width : source.height;
  const preset = $("preset").value;
  let outWidth = width, outHeight = height;
  if (preset === "custom") {
    outWidth = $("width").valueAsNumber;
    outHeight = $("height").valueAsNumber;
    if (![outWidth, outHeight].every(n => Number.isInteger(n) && n >= 1 && n <= 8192) || outWidth * outHeight > 16000000) {
      throw Error("Her kenar 1–8192 piksel, toplam alan en fazla 16 milyon piksel olabilir.");
    }
  } else if (preset !== "original") {
    [outWidth, outHeight] = preset.split("x").map(Number);
  }
  const scale = Math.max(outWidth / width, outHeight / height) * Number($("zoom").value);
  const cropWidth = Math.min(width, outWidth / scale);
  const cropHeight = Math.min(height, outHeight / scale);
  return { width, height, outWidth, outHeight, cropWidth, cropHeight };
}

function draw(canvas, f, preview) {
  const factor = preview ? Math.min(1, 800 / Math.max(f.outWidth, f.outHeight)) : 1;
  canvas.width = Math.max(1, Math.round(f.outWidth * factor));
  canvas.height = Math.max(1, Math.round(f.outHeight * factor));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Görsel çizilemedi. Daha küçük bir ölçü seç.");
  if ($("format").value === "jpg") {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.scale(canvas.width / f.cropWidth, canvas.height / f.cropHeight);
  ctx.translate(-(f.width - f.cropWidth) * $("x").value / 100, -(f.height - f.cropHeight) * $("y").value / 100);
  ctx.translate(f.width / 2, f.height / 2);
  if (mirrored) ctx.scale(-1, 1);
  ctx.rotate(turns * Math.PI / 2);
  ctx.drawImage(source.bitmap, -source.width / 2, -source.height / 2);
}

function refresh() {
  if (!source) return;
  document.querySelectorAll(".custom").forEach(el => { el.hidden = $("preset").value !== "custom"; });
  try {
    const f = frame();
    $("x").disabled = f.width - f.cropWidth < 0.001;
    $("y").disabled = f.height - f.cropHeight < 0.001;
    draw($("preview"), f, true);
    $("preview").hidden = false;
    $("dimensions").textContent = f.outWidth + " × " + f.outHeight + " px" +
      (source.scaled ? " · Büyük fotoğraf cihaz sınırına göre küçültüldü." : "");
    $("status").textContent = "";
    $("save").disabled = exporting;
  } catch (error) {
    $("preview").hidden = true;
    $("save").disabled = true;
    $("dimensions").textContent = "";
    $("status").textContent = error.message;
  }
}

$("file").addEventListener("change", async () => {
  const token = ++revision;
  source?.bitmap.close?.();
  source = null;
  $("work").hidden = true;
  const file = $("file").files[0];
  $("status").textContent = file ? "Fotoğraf açılıyor…" : "";
  if (!file) return;
  try {
    const decoded = await decode(file);
    if (revision !== token) { decoded.bitmap.close?.(); return; }
    source = decoded;
    reset();
    $("work").hidden = false;
    refresh();
  } catch (error) {
    if (revision === token) $("status").textContent = error.message || "Fotoğraf açılamadı.";
  }
});
$("work").addEventListener("input", refresh);
$("rotate").onclick = () => { turns = (turns + 1) % 4; refresh(); };
$("mirror").onclick = () => {
  mirrored = !mirrored;
  $("mirror").setAttribute("aria-pressed", String(mirrored));
  refresh();
};
$("reset").onclick = () => { reset(); refresh(); };
$("save").onclick = async () => {
  if (!source || exporting) return;
  const token = revision;
  const name = baseName($("file").files[0].name);
  const canvas = makeCanvas(1, 1);
  exporting = true;
  $("save").disabled = true;
  try {
    draw(canvas, frame(), false);
    const { blob, ext } = await encode(canvas, $("format").value);
    if (token === revision) {
      download(blob, name + "-kadraj." + ext);
      $("status").textContent = "Fotoğraf hazır.";
    }
  } catch (error) {
    if (token === revision) $("status").textContent = error.message || "Fotoğraf kaydedilemedi.";
  } finally {
    canvas.width = canvas.height = 0;
    exporting = false;
    $("save").disabled = !source || $("preview").hidden;
  }
};
