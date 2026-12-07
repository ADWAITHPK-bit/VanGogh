"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("preview");
const stage = $("stage");
const saveButton = $("save");
const rangeNames = ["turbulence", "scale", "brushwork", "stylization", "protection"];
const artworkDefaults = { turbulence: 45, scale: 56, brushwork: 58, stylization: 0, protection: 85 };
const photoDefaults = { turbulence: 24, scale: 56, brushwork: 45, stylization: 85, protection: 85 };
const previewLimit = 1200;
const exportPixelLimit = 24_000_000;
const stillTime = 1.8;
const motionAllowed = !matchMedia("(prefers-reduced-motion: reduce)").matches;
const unmodified = { turbulence: 0, scale: 0, brushwork: 0, stylization: 0, protection: 0 };
let renderer;
let image;
let currentName = "the-starry-night";
let previewOriginal = false;
let loadSequence = 0;
let frame;
let time = stillTime;
let lastFrameTime;
let exporting = false;
let settingValues = { ...unmodified };

function report(message) {
  $("status").textContent = message;
}

function showError(error) {
  report(error.message || "Something went wrong while processing this image.");
}

function updateControls() {
  for (const name of rangeNames) {
    const value = Number($(name).value);
    settingValues[name] = value / 100;
    $(`${name}-value`).value = `${value}%`;
  }
  queueFrame();
}

function applyDefaults() {
  const values = image?.flowMap.isPainting ? artworkDefaults : photoDefaults;
  for (const name of rangeNames) $(name).value = values[name];
  $("animate").checked = image?.flowMap.isPainting && motionAllowed;
  time = stillTime;
  lastFrameTime = undefined;
  updateControls();
}

function setMode(original) {
  previewOriginal = original;
  $("original").setAttribute("aria-pressed", String(original));
  $("effect").setAttribute("aria-pressed", String(!original));
  $("view-label").textContent = original ? "Original preview" : "Effect preview";
  queueFrame();
}

function fitSize(width, height, maxWidth, maxHeight) {
  const ratio = Math.min(maxWidth / width, maxHeight / height);
  return [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
}

function queueFrame() {
  if (!frame && image && renderer) frame = requestAnimationFrame(drawPreview);
}

function drawPreview(timestamp) {
  frame = undefined;
  const running = !previewOriginal && $("animate").checked && settingValues.turbulence > 0;
  if (running && lastFrameTime !== undefined) time = (time + Math.min(timestamp - lastFrameTime, 100) / 1000) % 18;
  lastFrameTime = running ? timestamp : undefined;
  const [cssWidth, cssHeight] = fitSize(image.width, image.height, stage.clientWidth, stage.clientHeight);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const density = Math.min(window.devicePixelRatio || 1, 1.5);
  const [width, height] = fitSize(image.width, image.height, Math.min(cssWidth * density, previewLimit), Math.min(cssHeight * density, previewLimit));
  try {
    renderer.draw(width, height, image, previewOriginal ? unmodified : settingValues, time);
    if (running) queueFrame();
  } catch (error) {
    showError(error);
  }
}

function boundedImage(source, sourceWidth, sourceHeight) {
  const maxSide = renderer.maxSide;
  const ratio = Math.min(1, maxSide / sourceWidth, maxSide / sourceHeight,
    Math.sqrt(exportPixelLimit / (sourceWidth * sourceHeight)));
  if (ratio === 1 && !(source instanceof HTMLImageElement)) return source;
  const resized = document.createElement("canvas");
  resized.width = Math.max(1, Math.floor(sourceWidth * ratio));
  resized.height = Math.max(1, Math.floor(sourceHeight * ratio));
  const ctx = resized.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, resized.width, resized.height);
  return resized;
}

function showImage(source, label, name, isPainting = false) {
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) throw new Error("This image has no readable dimensions.");
  const next = boundedImage(source, width, height);
  const flowMap = createFlowMap(next, isPainting);
  const paint = isPainting ? null : paintImage(next, flowMap);
  renderer.setImage(next, flowMap, paint);
  image?.bitmap.close?.();
  if (next !== source) source.close?.();
  const switchedSourceType = image?.flowMap.isPainting !== isPainting;
  image = { bitmap: next, width: next.naturalWidth || next.width, height: next.naturalHeight || next.height, flowMap, paint };
  currentName = name;
  $("preview-title").textContent = isPainting ? "The Starry Night" : label;
  $("preview-title").title = isPainting ? "" : label;
  $("filename").textContent = isPainting ? "Vincent van Gogh · 1889" : label;
  $("filename").hidden = !isPainting;
  $("restore").hidden = isPainting;
  $("style-controls").hidden = isPainting;
  $("protection-controls").hidden = isPainting;
  updateNeuralControl();
  $("dimensions").textContent = `${image.width.toLocaleString()} × ${image.height.toLocaleString()} px`;
  saveButton.disabled = exporting;
  time = stillTime;
  lastFrameTime = undefined;
  if (switchedSourceType) applyDefaults();
  setMode(false);
  return image.width !== width || image.height !== height;
}

function updateNeuralControl(message) {
  const active = Boolean(image?.useNeural);
  $("neural").disabled = Boolean(image?.neuralPending);
  $("neural").setAttribute("aria-pressed", String(active));
  $("neural").textContent = image?.neuralPending ? "Applying neural style…" : active ? "Use brush style" : "Use neural style";
  $("style-note").textContent = message || (active
    ? "Magenta style transfer using the original painting."
    : "Optional model download. Runs on this device.");
}

async function switchNeuralStyle() {
  const target = image;
  if (!target || target.flowMap.isPainting || !renderer || target.neuralPending) return;
  if (target.neuralPaint) {
    target.useNeural = !target.useNeural;
    renderer.setStyle(target.useNeural ? target.neuralPaint : target.paint);
    updateNeuralControl();
    setMode(false);
    return;
  }
  target.neuralPending = true;
  updateNeuralControl("Loading the model and styling this image…");
  let message;
  try {
    target.neuralPaint = await neuralPaintWithDeadline(target.bitmap);
    if (image !== target) return;
    target.useNeural = true;
    renderer?.setStyle(target.neuralPaint);
    if (settingValues.stylization === 0) {
      $("stylization").value = photoDefaults.stylization;
      updateControls();
    }
    setMode(false);
  } catch (error) {
    message = "Neural style is unavailable. Brush style is still active.";
    console.warn("Neural style failed:", error);
  } finally {
    target.neuralPending = false;
    if (image === target) updateNeuralControl(message);
  }
}

async function loadPainting() {
  if (!renderer) return;
  const request = ++loadSequence;
  try {
    const painting = new Image();
    painting.src = starryNightSource;
    await painting.decode();
    if (request !== loadSequence) return;
    showImage(painting, "The Starry Night", "the-starry-night", true);
    report("");
  } catch (error) {
    if (request === loadSequence) showError(error);
  }
}

async function decodeImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Try the image element as well for formats such as SVG.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const candidate = new Image();
    candidate.src = url;
    await candidate.decode();
    return candidate;
  } catch {
    throw new Error("This browser could not decode that image. Try a PNG, JPEG, WebP, or another browser-supported format.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadFile(file) {
  if (!file || !renderer) return;
  const request = ++loadSequence;
  let source;
  report(`Opening ${file.name}…`);
  try {
    source = await decodeImage(file);
    if (request !== loadSequence) {
      source.close?.();
      return;
    }
    const resized = showImage(source, file.name, file.name.replace(/\.[^.]+$/, "") || "image");
    report(resized ? "Image scaled down to fit this device’s rendering limits." : "");
  } catch (error) {
    source?.close?.();
    if (request === loadSequence) showError(error);
  }
}

function pngBlob(output) {
  return new Promise((resolve, reject) => {
    output.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("This device could not encode the PNG at this size."));
    }, "image/png");
  });
}

async function downloadImage() {
  if (!image || !renderer || exporting) return;
  exporting = true;
  saveButton.disabled = true;
  const name = `${currentName}-${previewOriginal ? "original" : "paintflow"}.png`;
  report("Preparing PNG…");
  try {
    const output = document.createElement("canvas");
    output.width = image.width;
    output.height = image.height;
    const ctx = output.getContext("2d");
    if (!ctx) throw new Error("This device could not allocate the export canvas.");
    const originalSettings = settingValues.turbulence === 0
      && (image.flowMap.isPainting || settingValues.stylization === 0);
    if (previewOriginal || originalSettings) {
      ctx.drawImage(image.bitmap, 0, 0);
    } else {
      renderer.draw(image.width, image.height, image, settingValues, time);
      ctx.drawImage(canvas, 0, 0);
      queueFrame();
    }
    const blob = await pngBlob(output);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    report(`PNG ready · ${output.width.toLocaleString()} × ${output.height.toLocaleString()} px`);
  } catch (error) {
    queueFrame();
    showError(error);
  } finally {
    exporting = false;
    saveButton.disabled = !renderer;
  }
}

$("choose").addEventListener("click", () => $("image-input").click());
$("restore").addEventListener("click", loadPainting);
$("neural").addEventListener("click", switchNeuralStyle);
$("image-input").addEventListener("change", (event) => {
  void loadFile(event.target.files[0]);
  event.target.value = "";
});
for (const name of rangeNames) $(name).addEventListener("input", updateControls);
$("animate").addEventListener("change", queueFrame);
$("original").addEventListener("click", () => setMode(true));
$("effect").addEventListener("click", () => setMode(false));
saveButton.addEventListener("click", downloadImage);
$("reset").addEventListener("click", () => {
  applyDefaults();
  setMode(false);
});

const hasFile = (event) => event.dataTransfer.types.includes("Files");
window.addEventListener("dragover", (event) => {
  if (hasFile(event)) event.preventDefault();
});
window.addEventListener("drop", (event) => {
  if (hasFile(event)) event.preventDefault();
  $("drop-overlay").hidden = true;
});
stage.addEventListener("dragover", (event) => {
  if (!hasFile(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  $("drop-overlay").hidden = false;
});
stage.addEventListener("dragleave", (event) => {
  if (!stage.contains(event.relatedTarget)) $("drop-overlay").hidden = true;
});
stage.addEventListener("drop", (event) => {
  if (hasFile(event)) void loadFile(event.dataTransfer.files[0]);
});
new ResizeObserver(queueFrame).observe(stage);
window.addEventListener("resize", queueFrame);
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  cancelAnimationFrame(frame);
  frame = undefined;
  renderer = undefined;
  saveButton.disabled = true;
  report("The graphics connection was interrupted. Waiting for the browser to restore it.");
});
canvas.addEventListener("webglcontextrestored", () => {
  try {
    renderer = createRenderer(canvas);
    if (image) {
      renderer.setImage(image.bitmap, image.flowMap, image.useNeural ? image.neuralPaint : image.paint);
      saveButton.disabled = exporting;
      queueFrame();
    }
    report("");
  } catch (error) {
    renderer = undefined;
    showError(error);
  }
});

try {
  renderer = createRenderer(canvas);
  $("animate").checked = motionAllowed;
  updateControls();
  void loadPainting();
} catch (error) {
  showError(error);
}
