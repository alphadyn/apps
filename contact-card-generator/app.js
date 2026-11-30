// Builds contact previews, vCard files, and QR codes in the browser.

const form = document.getElementById("contactForm");
const resultPanel = document.getElementById("resultPanel");
const emptyState = document.getElementById("emptyState");
const cardInitials = document.getElementById("cardInitials");
const cardPhoto = document.getElementById("cardPhoto");
const cardName = document.getElementById("cardName");
const cardRole = document.getElementById("cardRole");
const cardContactHint = document.getElementById("cardContactHint");
const cardAddress = document.getElementById("cardAddress");
const cardPreview = document.querySelector(".sample-card");
const cardContacts = [
  document.getElementById("cardEmail"),
  document.getElementById("cardMobile"),
  document.getElementById("cardWorkPhone"),
  document.getElementById("cardWebsite"),
];
const vcfPreview = document.getElementById("vcfPreview");
const previewName = document.getElementById("previewName");
const qrCodeEl = document.getElementById("qrCode");
const qrNote = document.getElementById("qrNote");
const downloadVcfBtn = document.getElementById("downloadVcfBtn");
const downloadQrBtn = document.getElementById("downloadQrBtn");
const downloadPreviewBtn = document.getElementById("downloadPreviewBtn");
const photoInput = document.getElementById("photoInput");
const photoPreview = document.getElementById("photoPreview");
const removePhotoBtn = document.getElementById("removePhotoBtn");

const PHOTO_MAX_DIMENSION = 240;
const PHOTO_JPEG_QUALITY = 0.8;
const FIELD_IDS = [
  "firstName", "middleName", "lastName", "organization", "jobTitle",
  "phoneMobile", "phoneWork", "email", "website",
  "street", "city", "state", "postalCode", "country", "birthday", "notes",
];
const contactFields = Object.fromEntries(
  FIELD_IDS.map((id) => [id, document.getElementById(id)])
);

let currentVcf = "";
let currentFileName = "contact.vcf";
let photoVersion = 0;
let imageRendererPromise;
// Base64 JPEG data (no data URL prefix) for the currently selected profile picture, if any.
let currentPhotoBase64 = "";

// Escapes text per the vCard 3.0 spec (RFC 2426): backslash, comma, semicolon, newline.
function escapeVcfValue(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    .replace(/\r\n|\r|\n/g, "\\n");
}

function getFieldValue(id) {
  return contactFields[id].value.trim();
}

function getContactFields() {
  return {
    ...Object.fromEntries(FIELD_IDS.map((id) => [id, getFieldValue(id)])),
    photoBase64: currentPhotoBase64,
  };
}

function getFullName(fields) {
  return [fields.firstName, fields.middleName, fields.lastName].filter(Boolean).join(" ");
}

function getFileStem(name) {
  return name.replace(/[^a-z0-9]+/gi, "_").toLowerCase() || "contact";
}

function invalidateResult() {
  resultPanel.hidden = true;
  emptyState.hidden = false;
  currentVcf = "";
}

function updateCardPreview() {
  const firstName = getFieldValue("firstName");
  const middleName = getFieldValue("middleName");
  const lastName = getFieldValue("lastName");
  const organization = getFieldValue("organization");
  const jobTitle = getFieldValue("jobTitle");
  const contacts = [
    getFieldValue("email"),
    getFieldValue("phoneMobile"),
    getFieldValue("phoneWork"),
    getFieldValue("website"),
  ];
  const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
  const initials = [firstName, middleName, lastName]
    .filter(Boolean)
    .map((name) => name[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const role = [jobTitle, organization].filter(Boolean).join(" at ");
  const street = getFieldValue("street");
  const city = getFieldValue("city");
  const state = getFieldValue("state");
  const postalCode = getFieldValue("postalCode");
  const country = getFieldValue("country");
  const locality = [city, state].filter(Boolean).join(", ");
  const address = [street, [locality, postalCode].filter(Boolean).join(" "), country]
    .filter(Boolean)
    .join(" · ");

  cardInitials.textContent = initials || "YC";
  cardPhoto.hidden = !currentPhotoBase64;
  cardInitials.hidden = Boolean(currentPhotoBase64);
  if (currentPhotoBase64) {
    const photoUrl = `data:image/jpeg;base64,${currentPhotoBase64}`;
    if (cardPhoto.src !== photoUrl) cardPhoto.src = photoUrl;
  } else {
    cardPhoto.removeAttribute("src");
  }
  cardName.textContent = fullName || "Your name";
  cardRole.textContent = role || "Title at Organization";

  cardContacts.forEach((element, index) => {
    element.textContent = contacts[index];
    element.hidden = !contacts[index];
  });
  cardAddress.textContent = address;
  cardAddress.hidden = !address;
  cardContactHint.hidden = contacts.some(Boolean) || Boolean(address);
}

// Folds a property line to 75 octets per line per RFC 2426, with continuation lines indented by one space.
function foldVcfLine(line) {
  const maxLength = 75;
  if (line.length <= maxLength) return line;

  const chunks = [line.slice(0, maxLength)];
  let rest = line.slice(maxLength);
  while (rest.length > 0) {
    chunks.push(" " + rest.slice(0, maxLength - 1));
    rest = rest.slice(maxLength - 1);
  }
  return chunks.join("\r\n");
}

function buildVcf(fields, options) {
  const includePhoto = !options || options.includePhoto !== false;
  const {
    firstName,
    middleName,
    lastName,
    organization,
    jobTitle,
    phoneMobile,
    phoneWork,
    email,
    website,
    street,
    city,
    state,
    postalCode,
    country,
    birthday,
    notes,
    photoBase64,
  } = fields;

  const fullName = getFullName(fields) || "Unnamed Contact";

  const lines = ["BEGIN:VCARD", "VERSION:3.0"];

  lines.push(
    `N:${escapeVcfValue(lastName)};${escapeVcfValue(firstName)};${escapeVcfValue(middleName)};;`
  );
  lines.push(`FN:${escapeVcfValue(fullName)}`);

  if (includePhoto && photoBase64) {
    lines.push(foldVcfLine(`PHOTO;ENCODING=b;TYPE=JPEG:${photoBase64}`));
  }

  if (organization) lines.push(`ORG:${escapeVcfValue(organization)}`);
  if (jobTitle) lines.push(`TITLE:${escapeVcfValue(jobTitle)}`);
  if (phoneMobile) lines.push(`TEL;TYPE=CELL,VOICE:${escapeVcfValue(phoneMobile)}`);
  if (phoneWork) lines.push(`TEL;TYPE=WORK,VOICE:${escapeVcfValue(phoneWork)}`);
  if (email) lines.push(`EMAIL;TYPE=INTERNET:${escapeVcfValue(email)}`);
  if (website) lines.push(`URL:${escapeVcfValue(website)}`);

  if (street || city || state || postalCode || country) {
    lines.push(
      `ADR;TYPE=HOME:;;${escapeVcfValue(street)};${escapeVcfValue(city)};${escapeVcfValue(state)};${escapeVcfValue(postalCode)};${escapeVcfValue(country)}`
    );
  }

  if (birthday) {
    lines.push(`BDAY:${birthday.replace(/-/g, "")}`);
  }

  if (notes) lines.push(`NOTE:${escapeVcfValue(notes)}`);

  lines.push("END:VCARD");

  // vCard spec requires CRLF line endings.
  return { vcf: lines.join("\r\n") + "\r\n", fullName };
}

function renderQrCode(text) {
  qrCodeEl.innerHTML = "";
  // typeNumber 0 lets the library auto-size to fit the data.
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  qrCodeEl.innerHTML = qr.createSvgTag({ scalable: true });
  const svg = qrCodeEl.querySelector("svg");
  if (svg) {
    svg.removeAttribute("width");
    svg.removeAttribute("height");
  }
}

// A vCard photo can make the QR payload too dense to encode; fall back to a photo-less version when that happens.
function renderQrCodeWithFallback(fields) {
  const { vcf: fullVcf } = buildVcf(fields, { includePhoto: true });
  try {
    renderQrCode(fullVcf);
    qrNote.hidden = true;
  } catch (error) {
    if (!fields.photoBase64 || typeof qrcode !== "function") throw error;
    const { vcf: vcfWithoutPhoto } = buildVcf(fields, { includePhoto: false });
    renderQrCode(vcfWithoutPhoto);
    qrNote.textContent = "The profile picture made the QR code too dense, so the QR code excludes the photo. The downloaded .vcf file still includes it.";
    qrNote.hidden = false;
  }
}

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not create an image.");
  return { canvas, context };
}

function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create the PNG image."));
    }, "image/png");
  });
}

async function readImageAsResizedJpegBase64(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, PHOTO_MAX_DIMENSION / Math.max(image.width, image.height));
    const { canvas, context } = createCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale))
    );
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", PHOTO_JPEG_QUALITY).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImageRenderer() {
  if (!imageRendererPromise) {
    imageRendererPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";
      script.integrity = "sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H";
      script.crossOrigin = "anonymous";
      script.onload = () => resolve(html2canvas);
      script.onerror = () => {
        script.remove();
        imageRendererPromise = undefined;
        reject(new Error("The image renderer could not be loaded."));
      };
      document.head.appendChild(script);
    });
  }
  return imageRendererPromise;
}

function downloadBlob(content, mimeType, fileName) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give browsers time to start reading the download before releasing its URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  if (!file) return;
  const version = ++photoVersion;

  try {
    const photo = await readImageAsResizedJpegBase64(file);
    if (version !== photoVersion) return;
    currentPhotoBase64 = photo;
    photoPreview.src = `data:image/jpeg;base64,${currentPhotoBase64}`;
    photoPreview.hidden = false;
    removePhotoBtn.hidden = false;
    invalidateResult();
    updateCardPreview();
  } catch (error) {
    if (version !== photoVersion) return;
    console.error("Could not read the profile photo:", error);
    window.alert("Could not read that image file. Please try a different one.");
    photoInput.value = "";
  }
});

removePhotoBtn.addEventListener("click", () => {
  photoVersion++;
  currentPhotoBase64 = "";
  photoInput.value = "";
  photoPreview.src = "";
  photoPreview.hidden = true;
  removePhotoBtn.hidden = true;
  invalidateResult();
  updateCardPreview();
});

form.addEventListener("input", () => {
  updateCardPreview();
  invalidateResult();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const fields = getContactFields();

  const hasAnyValue = Object.entries(fields).some(
    ([key, value]) => key !== "photoBase64" && value.length > 0
  );
  if (!hasAnyValue && !currentPhotoBase64) {
    window.alert("Please fill in at least one field before generating a contact card.");
    return;
  }

  const { vcf, fullName } = buildVcf(fields);
  try {
    renderQrCodeWithFallback(fields);
  } catch (error) {
    invalidateResult();
    console.error("Could not generate the contact QR code:", error);
    window.alert("Could not generate the QR code. Check your connection or shorten the contact details and try again.");
    return;
  }
  currentVcf = vcf;
  currentFileName = `${getFileStem(fullName)}.vcf`;

  vcfPreview.textContent = vcf;
  previewName.textContent = fullName;

  resultPanel.hidden = false;
  emptyState.hidden = true;
  previewName.focus({ preventScroll: true });
  resultPanel.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    block: "nearest",
  });
});

form.addEventListener("reset", () => {
  invalidateResult();
  photoVersion++;
  currentPhotoBase64 = "";
  photoPreview.src = "";
  photoPreview.hidden = true;
  removePhotoBtn.hidden = true;
  setTimeout(updateCardPreview, 0);
});

updateCardPreview();

downloadPreviewBtn.addEventListener("click", async () => {
  downloadPreviewBtn.disabled = true;
  downloadPreviewBtn.setAttribute("aria-busy", "true");
  try {
    const renderImage = await loadImageRenderer();
    const fileName = `${getFileStem(getFullName(getContactFields()))}_card.png`;
    if (!cardPhoto.hidden) await cardPhoto.decode();
    const canvas = await renderImage(cardPreview, {
      backgroundColor: null,
      scale: 3,
      logging: false,
    });
    const blob = await canvasToPng(canvas);
    downloadBlob(blob, "image/png", fileName);
  } catch (error) {
    console.error("Could not download the card preview:", error);
    window.alert("Could not download the preview image. Please check your connection and try again.");
  } finally {
    downloadPreviewBtn.disabled = false;
    downloadPreviewBtn.removeAttribute("aria-busy");
  }
});

downloadVcfBtn.addEventListener("click", () => {
  if (!currentVcf) return;
  downloadBlob(currentVcf, "text/vcard;charset=utf-8", currentFileName);
});

downloadQrBtn.addEventListener("click", async () => {
  const svg = qrCodeEl.querySelector("svg");
  if (!svg) return;

  const svgData = new XMLSerializer().serializeToString(svg);
  const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);

  const fileName = currentFileName.replace(/\.vcf$/i, "_qr.png");
  downloadQrBtn.disabled = true;
  downloadQrBtn.setAttribute("aria-busy", "true");
  try {
    const image = new Image();
    image.src = svgUrl;
    await image.decode();
    const { canvas, context } = createCanvas(512, 512);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    downloadBlob(await canvasToPng(canvas), "image/png", fileName);
  } catch (error) {
    console.error("Could not download the QR code:", error);
    window.alert("Could not download the QR code. Please try again.");
  } finally {
    URL.revokeObjectURL(svgUrl);
    downloadQrBtn.disabled = false;
    downloadQrBtn.removeAttribute("aria-busy");
  }
});
