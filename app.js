const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyLy3g9nKsVYdMhGE-D5zLMpkG6TrvQakz57ZETxoGYsugfFb4fULw0z8VmpyaTOVGR9A/exec";

// --- Navigation entre les deux formulaires ---
const tabButtons = document.querySelectorAll(".tab-btn");
const sections = document.querySelectorAll(".form-section");
const statusBanner = document.getElementById("status-banner");

function showBanner(type, message) {
  statusBanner.className = `status-banner ${type}`;
  statusBanner.textContent = message;
  statusBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => b.classList.remove("active"));
    sections.forEach((s) => s.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.target).classList.add("active");
    statusBanner.className = "status-banner hidden";
  });
});

// --- Zone de signature (Canvas tactile + souris) ---
const canvas = document.getElementById("signature-pad");
const ctx = canvas.getContext("2d");
const clearSigBtn = document.getElementById("clear-signature");

let drawing = false;
let hasSignature = false;

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.max(window.devicePixelRatio || 1, 1);
  const snapshot = hasSignature ? canvas.toDataURL("image/png") : null;

  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#111111";

  if (snapshot) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
    img.src = snapshot;
  }
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function getPointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
  };
}

canvas.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  drawing = true;
  const pos = getPointerPos(e);
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y);
});

canvas.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  e.preventDefault();
  const pos = getPointerPos(e);
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();
  hasSignature = true;
});

function stopDrawing(e) {
  if (!drawing) return;
  drawing = false;
  if (e && e.pointerId && canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
}

canvas.addEventListener("pointerup", stopDrawing);
canvas.addEventListener("pointercancel", stopDrawing);

clearSigBtn.addEventListener("click", () => {
  const rect = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);
  hasSignature = false;
});

// --- Compression / redimensionnement photo côté client ---
async function compressImageFile(file, maxWidth = 1280, quality = 0.78) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }

  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offCtx = offscreen.getContext("2d");
  offCtx.drawImage(img, 0, 0, width, height);

  return offscreen.toDataURL("image/jpeg", quality);
}

// --- Gestion des photos pour Formulaire 2 ---
const encresInput = document.getElementById("d_encres");
const sterilesInput = document.getElementById("d_steriles");
const previewEncres = document.getElementById("preview-encres");
const previewSteriles = document.getElementById("preview-steriles");

let encresPhotos = [];
let sterilesPhotos = [];

function renderPreviews(container, list, onRemove) {
  container.innerHTML = "";
  list.forEach((base64, index) => {
    const item = document.createElement("div");
    item.className = "preview-item";

    const img = document.createElement("img");
    img.src = base64;
    img.alt = `Photo ${index + 1}`;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "remove-photo-btn";
    delBtn.textContent = "Supprimer";
    delBtn.addEventListener("click", () => onRemove(index));

    item.appendChild(img);
    item.appendChild(delBtn);
    container.appendChild(item);
  });
}

async function handlePhotoSelection(inputEl, targetArray, previewContainer, removeFn) {
  const files = Array.from(inputEl.files || []);
  if (!files.length) return;

  showBanner("info", "Traitement et compression des photos en cours...");
  try {
    for (const file of files) {
      const compressed = await compressImageFile(file);
      targetArray.push(compressed);
    }
    renderPreviews(previewContainer, targetArray, removeFn);
    statusBanner.className = "status-banner hidden";
  } catch (err) {
    showBanner("error", "Erreur lors de la lecture d'une photo.");
  } finally {
    inputEl.value = "";
  }
}

encresInput.addEventListener("change", () =>
  handlePhotoSelection(encresInput, encresPhotos, previewEncres, (idx) => {
    encresPhotos.splice(idx, 1);
    renderPreviews(previewEncres, encresPhotos, arguments.callee);
  })
);

sterilesInput.addEventListener("change", () =>
  handlePhotoSelection(sterilesInput, sterilesPhotos, previewSteriles, (idx) => {
    sterilesPhotos.splice(idx, 1);
    renderPreviews(previewSteriles, sterilesPhotos, arguments.callee);
  })
);

async function postToAppsScript(payload) {
  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.startsWith("COLLEZ_ICI")) {
    throw new Error("URL Google Apps Script non configurée dans app.js.");
  }

  const response = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Erreur réseau (${response.status})`);
  }

  const data = await response.json();
  if (!data.ok) {
    throw new Error(data.error || "Erreur lors de la génération du PDF.");
  }
  return data;
}

// --- Soumission Formulaire 1 (Consentement) ---
const consentementSection = document.getElementById("form-consentement");
const submitConsentementBtn = document.getElementById("submit-consentement");

submitConsentementBtn.addEventListener("click", async () => {
  const inputs = consentementSection.querySelectorAll("input");
  for (const el of inputs) {
    if (!el.checkValidity()) {
      el.reportValidity();
      return;
    }
  }

  if (!hasSignature) {
    showBanner("error", "Veuillez apposer votre signature avant de soumettre.");
    return;
  }

  const getVal = (name) => consentementSection.querySelector(`[name="${name}"]`)?.value.trim() || "";
  const getChecked = (name) =>
    consentementSection.querySelector(`[name="${name}"]`)?.checked ? "Oui" : "Non";
  const getRadio = (name) =>
    consentementSection.querySelector(`[name="${name}"]:checked`)?.value || "";

  const payload = {
    formType: "consentement",
    nomPrenom: getVal("nom_prenom"),
    dateNaissance: getVal("date_naissance"),
    pieceIdentite: getVal("piece_identite"),
    certifieMajeur: getChecked("certifie_majeur"),
    luCompris: getChecked("lu_compris"),
    email: getVal("email"),
    telephone: getVal("telephone"),
    absenceContreIndication: getChecked("absence_contre_indication"),
    infoRisquesSoins: getChecked("info_risques_soins"),
    conservation3Ans: getChecked("conservation_3_ans"),
    consentementActe: getChecked("consentement_acte"),
    engagementSoins: getChecked("engagement_soins"),
    caractereVolontaire: getChecked("caractere_volontaire"),
    videoprotection: getChecked("videoprotection"),
    artiste: getVal("artiste"),
    emplacementTaille: getVal("emplacement_taille"),
    droitImage: getRadio("droit_image"),
    droitReseaux: getRadio("droit_reseaux"),
    signatureDataUrl: canvas.toDataURL("image/png"),
    dateActe: getVal("date_acte"),
    mentionConsentement: getVal("mention_consentement"),
  };

  submitConsentementBtn.disabled = true;
  showBanner("info", "Génération du PDF et envoi vers Google Drive...");

  try {
    const res = await postToAppsScript(payload);
    showBanner("success", `PDF enregistré dans Google Drive : ${res.fileName}`);
    inputs.forEach((el) => {
      if (el.type === "checkbox" || el.type === "radio") el.checked = false;
      else el.value = "";
    });
    clearSigBtn.click();
  } catch (err) {
    showBanner("error", `Échec de l'envoi : ${err.message}`);
  } finally {
    submitConsentementBtn.disabled = false;
  }
});

// --- Soumission Formulaire 2 (Décharges Artistes) ---
const dechargesForm = document.getElementById("decharges-form");
const submitDechargesBtn = document.getElementById("submit-decharges");

dechargesForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!dechargesForm.checkValidity()) {
    dechargesForm.reportValidity();
    return;
  }

  if (encresPhotos.length === 0 || sterilesPhotos.length === 0) {
    showBanner(
      "error",
      "Veuillez ajouter au moins une photo pour ENCRES UTILISEES et pour STERILES UTILISES."
    );
    return;
  }

  const payload = {
    formType: "decharges",
    artisteRealisantActe: document.getElementById("d_artiste").value.trim(),
    nomPrenomClient: document.getElementById("d_nom_prenom").value.trim(),
    dateActe: document.getElementById("d_date_acte").value,
    encresPhotos,
    sterilesPhotos,
  };

  submitDechargesBtn.disabled = true;
  showBanner("info", "Génération du PDF avec photos et envoi vers Google Drive...");

  try {
    const res = await postToAppsScript(payload);
    showBanner("success", `PDF enregistré dans Google Drive : ${res.fileName}`);
    dechargesForm.reset();
    encresPhotos = [];
    sterilesPhotos = [];
    renderPreviews(previewEncres, encresPhotos, () => {});
    renderPreviews(previewSteriles, sterilesPhotos, () => {});
  } catch (err) {
    showBanner("error", `Échec de l'envoi : ${err.message}`);
  } finally {
    submitDechargesBtn.disabled = false;
  }
});