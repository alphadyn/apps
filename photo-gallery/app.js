const PHOTO_COUNT = 10;
const IMAGE_SOURCE = "https://images.unsplash.com";
const FALLBACK_IMAGE = "preview-photo.jpg";
const ROTATE_INTERVAL_MS = 4000;
const SWIPE_THRESHOLD = 50;
const TAP_SLOP = 12;
const DOUBLE_TAP_DELAY = 300;
const DOUBLE_TAP_DISTANCE = 32;
const PREVIEW_DESCRIPTION = "A pastel sunset over a turquoise beach.";

const PHOTO_DESCRIPTIONS = {
  "unsplash:photo-1500530855697-b586d89ba3ee": "A road through a rocky desert landscape.",
  "unsplash:photo-1470770841072-f978cf4d019e": "A cabin beside a lake surrounded by mountains.",
  "unsplash:photo-1501785888041-af3ef285b470": "A boat on a turquoise lake between mountains.",
  "unsplash:photo-1464822759023-fed622ff2c3b": "A mountain valley with a lake and evergreen trees.",
  "unsplash:photo-1470252649378-9c29740c9fa8": "Sunrise over a misty field.",
  "unsplash:photo-1500534623283-312aade485b7": "The sun setting over layers of mountains.",
  "unsplash:photo-1518837695005-2083093ee35b": "Waves on the surface of the ocean.",
  "unsplash:photo-1507525428034-b723cf961d3e": PREVIEW_DESCRIPTION,
  "unsplash:photo-1472214103451-9374bd1c798e": "Green hills beneath a colorful sky.",
  "unsplash:photo-1441974231531-c6227db76b6e": "Sunlight falling on a path through a forest.",
  "unsplash:photo-1470071459604-3b5ec3a7fe05": "Misty green hills beneath a cloudy sky.",
  "unsplash:photo-1482938289607-e9573fc25ebb": "A river winding through a mountain valley.",
  "unsplash:photo-1497250681960-ef046c08a56e": "A close view of green fern leaves.",
  "unsplash:photo-1511497584788-876760111969": "A mountain seen through evergreen trees.",
  "unsplash:photo-1500534314209-a25ddb2bd429": "Layers of mountains fading into the distance.",
  "unsplash:photo-1472396961693-142e6e269027": "A deer in a meadow below a rocky mountain.",
  "unsplash:photo-1482192596544-9eb780fc7f66": "Mist drifting through a forest.",
  "unsplash:photo-1454496522488-7a8e488e8606": "Snow-covered mountain peaks beneath clouds.",
  "unsplash:photo-1464278533981-50106e6176b1": "Mountains reflected in a calm lake.",
  "unsplash:photo-1469474968028-56623f02e42e": "Sunlight over a hazy mountain valley.",
  "unsplash:photo-1449824913935-59a10b8d2000": "A city street lined with tall buildings.",
  "unsplash:photo-1477959858617-67f85cf4f1df": "An aerial view of a city skyline at dusk.",
  "unsplash:photo-1519501025264-65ba15a82390": "A city street illuminated at night.",
  "unsplash:photo-1514565131-fce0801e5785": "A city skyline across the water at dusk.",
  "unsplash:photo-1511818966892-d7d671e672a2": "A view looking up between skyscrapers.",
  "unsplash:photo-1487958449943-2429e8be8625": "A modern white building against a bright sky.",
  "unsplash:photo-1518005020951-eccb494ad742": "Curved modern buildings framing the sky.",
  "unsplash:photo-1494526585095-c41746248156": "A modern house illuminated at dusk.",
  "unsplash:photo-1488646953014-85cb44e25828": "A map, camera, and travel accessories on a table.",
  "unsplash:photo-1502602898657-3e91760cbb34": "The Eiffel Tower beside the Seine at dusk.",
  "unsplash:photo-1516483638261-f4dbaf036963": "Colorful buildings on a rocky seaside cliff.",
  "unsplash:photo-1523906834658-6e24ef2386f9": "A boat on a canal beneath a bridge in Venice.",
  "unsplash:photo-1533105079780-92b9be482077": "White buildings and steps overlooking a blue sea.",
  "unsplash:photo-1534447677768-be436bb09401": "A starry sky reflected in still water.",
  "unsplash:photo-1462331940025-496dfbfc7564": "A colorful nebula in space.",
  "unsplash:photo-1446776811953-b23d57bd21aa": "Earth viewed from space.",
  "unsplash:photo-1419242902214-272b3f66ee7a": "A star-filled sky above dark hills.",
  "unsplash:photo-1531366936337-7c912a4589a7": "The northern lights above a snowy landscape.",
  "unsplash:photo-1546182990-dffeafbe841d": "A lion walking through grass.",
  "unsplash:photo-1549366021-9f761d450615": "An elephant in a dark forest.",
  "unsplash:photo-1552728089-57bdde30beb3": "A green parrot perched on a branch.",
  "unsplash:photo-1452570053594-1b985d6ea890": "A blue-and-yellow macaw perched in a tree.",
  "unsplash:photo-1561731216-c3a4d99437d5": "A tiger walking through grass.",
  "unsplash:photo-1552083375-1447ce886485": "A blue lake surrounded by wooded hills.",
  "unsplash:photo-1490750967868-88aa4486c946": "Yellow flowers against a blue sky.",
  "unsplash:photo-1490730141103-6cac27aaab94": "A person silhouetted against a colorful sunset over water.",
  "unsplash:photo-1457089328109-e5d9bd499191": "A colorful bouquet against a dark background.",
  "unsplash:photo-1462275646964-a0e3386b89fa": "Pink blossoms on a tree.",
  "unsplash:photo-1519681393784-d120267933ba": "Snowy mountain peaks beneath a starry sky.",
  "unsplash:photo-1509316785289-025f5b846b35": "Red rock formations in a desert.",
  "unsplash:photo-1473580044384-7ba9967e16a0": "Sand dunes beneath a hazy sun.",
  "unsplash:photo-1468581264429-2548ef9eb732": "A calm blue sea stretching to the horizon.",
  "unsplash:photo-1433086966358-54859d0ed716": "A waterfall surrounded by green forest.",
  "unsplash:photo-1519904981063-b0cf448d479e": "A hiker overlooking a misty mountain range.",
  "unsplash:photo-1504608524841-42fe6f032b4b": "Sunlight breaking through clouds.",
  "unsplash:photo-1473448912268-2022ce9509d8": "A river flowing through an evergreen forest.",
  "unsplash:photo-1502082553048-f009c37129b9": "A solitary tree in a grassy field.",
  "unsplash:photo-1493246507139-91e8fad9978e": "Mountains reflected in a turquoise lake at sunset.",
  "unsplash:photo-1475924156734-496f6cac6ec1": "A rocky coast beneath a colorful evening sky.",
  "unsplash:photo-1518098268026-4e89f1a2cd8e": "A winding path through green hills at sunset.",
  "picsum:0": "A laptop and coffee on a wooden table.",
  "picsum:1": "A person using a laptop at a wooden table.",
  "picsum:2": "A laptop and coffee on a wooden table.",
  "picsum:3": "A person holding a phone in front of a laptop.",
  "picsum:4": "A person writing in a notebook beside a laptop.",
  "picsum:5": "A person typing on a laptop at a wooden table.",
  "picsum:6": "An open laptop on a wooden table.",
  "picsum:7": "People working together at a table with coffee and devices.",
  "picsum:8": "A laptop, notebook, phone, and coffee viewed from above.",
  "picsum:9": "A laptop, phone, and drink on a wooden table.",
  "picsum:10": "A forest and distant mountains under a blue sky.",
  "picsum:11": "A river winding through a green valley.",
  "picsum:12": "Rocks on a sandy beach beside the sea.",
  "picsum:13": "A pebbled shore beside blue water and trees.",
  "picsum:14": "A rocky coastline beside a calm sea.",
  "picsum:15": "A waterfall in a rocky forested ravine.",
  "picsum:16": "A rocky shore overlooking blue water.",
  "picsum:17": "A path through a grassy clearing toward a forest.",
  "picsum:18": "Tall grass in a sunlit meadow.",
  "picsum:19": "A moss-covered rock beneath trees.",
  "picsum:20": "A laptop and design materials arranged on a desk.",
  "picsum:21": "White high-heeled shoes against a red background.",
  "picsum:22": "A person walking across a road.",
  "picsum:23": "Forks arranged against a dark background.",
};

const PHOTO_IDS = [
  "photo-1500530855697-b586d89ba3ee",
  "photo-1470770841072-f978cf4d019e",
  "photo-1501785888041-af3ef285b470",
  "photo-1464822759023-fed622ff2c3b",
  "photo-1470252649378-9c29740c9fa8",
  "photo-1500534623283-312aade485b7",
  "photo-1518837695005-2083093ee35b",
  "photo-1507525428034-b723cf961d3e",
  "photo-1472214103451-9374bd1c798e",
  "photo-1441974231531-c6227db76b6e",
  "photo-1470071459604-3b5ec3a7fe05",
  "photo-1482938289607-e9573fc25ebb",
  "photo-1497250681960-ef046c08a56e",
  "photo-1511497584788-876760111969",
  "photo-1500534314209-a25ddb2bd429",
  "photo-1472396961693-142e6e269027",
  "photo-1482192596544-9eb780fc7f66",
  "photo-1454496522488-7a8e488e8606",
  "photo-1464278533981-50106e6176b1",
  "photo-1469474968028-56623f02e42e",
  "photo-1449824913935-59a10b8d2000",
  "photo-1477959858617-67f85cf4f1df",
  "photo-1519501025264-65ba15a82390",
  "photo-1514565131-fce0801e5785",
  "photo-1511818966892-d7d671e672a2",
  "photo-1487958449943-2429e8be8625",
  "photo-1518005020951-eccb494ad742",
  "photo-1494526585095-c41746248156",
  "photo-1488646953014-85cb44e25828",
  "photo-1502602898657-3e91760cbb34",
  "photo-1516483638261-f4dbaf036963",
  "photo-1523906834658-6e24ef2386f9",
  "photo-1533105079780-92b9be482077",
  "photo-1534447677768-be436bb09401",
  "photo-1462331940025-496dfbfc7564",
  "photo-1446776811953-b23d57bd21aa",
  "photo-1419242902214-272b3f66ee7a",
  "photo-1531366936337-7c912a4589a7",
  "photo-1546182990-dffeafbe841d",
  "photo-1549366021-9f761d450615",
  "photo-1552728089-57bdde30beb3",
  "photo-1452570053594-1b985d6ea890",
  "photo-1561731216-c3a4d99437d5",
  "photo-1552083375-1447ce886485",
  "photo-1490750967868-88aa4486c946",
  "photo-1490730141103-6cac27aaab94",
  "photo-1457089328109-e5d9bd499191",
  "photo-1462275646964-a0e3386b89fa",
  "photo-1519681393784-d120267933ba",
  "photo-1509316785289-025f5b846b35",
  "photo-1473580044384-7ba9967e16a0",
  "photo-1468581264429-2548ef9eb732",
  "photo-1433086966358-54859d0ed716",
  "photo-1519904981063-b0cf448d479e",
  "photo-1504608524841-42fe6f032b4b",
  "photo-1473448912268-2022ce9509d8",
  "photo-1502082553048-f009c37129b9",
  "photo-1493246507139-91e8fad9978e",
  "photo-1475924156734-496f6cac6ec1",
  "photo-1518098268026-4e89f1a2cd8e",
];

const PHOTO_CATALOG = [
  ...PHOTO_IDS.map((id) => ({ id, source: "unsplash", description: PHOTO_DESCRIPTIONS[`unsplash:${id}`] })),
  ...PICSUM_PHOTOS.map((photo) => ({ ...photo, source: "picsum", description: PHOTO_DESCRIPTIONS[`picsum:${photo.id}`] })),
];

function selectPhotos() {
  const photos = [...PHOTO_CATALOG];
  for (let i = photos.length - 1; i > 0; i--) {
    const randomIndex = Math.floor(Math.random() * (i + 1));
    [photos[i], photos[randomIndex]] = [photos[randomIndex], photos[i]];
  }

  return photos.slice(0, PHOTO_COUNT);
}

const track = document.getElementById("carousel-track");
const thumbnails = document.getElementById("thumbnails");
const caption = document.getElementById("caption");
const prevBtn = document.getElementById("prev-btn");
const nextBtn = document.getElementById("next-btn");
const playBtn = document.getElementById("play-btn");
const infoBtn = document.getElementById("info-btn");
const saveBtn = document.getElementById("save-btn");
const photoInfo = document.getElementById("photo-info");
const playIcon = document.getElementById("play-icon");
const pauseIcon = document.getElementById("pause-icon");
const carousel = document.getElementById("carousel");
const controls = document.getElementById("gallery-controls");

let current = 0;
let playing = true;
let timerId = null;
let gesture = null;
let pendingTap = null;
let showInfo = false;

function photoUrl(photo, width) {
  if (photo.source === "picsum") {
    const imageWidth = Math.min(width, photo.width);
    const imageHeight = Math.max(1, Math.round(imageWidth * photo.height / photo.width));
    return `https://picsum.photos/id/${photo.id}/${imageWidth}/${imageHeight}`;
  }
  return `${IMAGE_SOURCE}/${photo.id}?auto=format&fit=crop&w=${width}&q=80`;
}

function createPhotoImage(photo, { alt, width, loading = "lazy" }) {
  const img = document.createElement("img");
  img.alt = alt;
  img.loading = loading;
  img.draggable = false;
  img.addEventListener("error", () => {
    console.error("Unable to load gallery photo:", img.src);
    img.dataset.fallback = "true";
    img.src = FALLBACK_IMAGE;
    if (img.closest(".slide.active")) renderSlide();
  }, { once: true });
  img.src = photoUrl(photo, width);
  return img;
}

function buildSlides(photos) {
  return photos.map((photo, index) => {
    const label = `Photo ${index + 1} of ${photos.length}`;
    const slide = document.createElement("div");
    slide.className = "slide";
    const image = createPhotoImage(photo, { alt: "", width: 1200, loading: index === 0 ? "eager" : "lazy" });
    slide.appendChild(image);
    track.appendChild(slide);

    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = "thumb";
    thumb.setAttribute("aria-label", `Go to ${label}`);
    thumb.appendChild(createPhotoImage(photo, { alt: "", width: 160 }));
    thumb.addEventListener("click", () => goTo(index));
    thumbnails.appendChild(thumb);

    return { slide, thumb, image, photo };
  });
}

const slides = buildSlides(selectPhotos());

function renderSlide() {
  slides.forEach(({ slide, thumb }, index) => {
    const active = index === current;
    slide.classList.toggle("active", active);
    slide.setAttribute("aria-hidden", String(!active));
    thumb.setAttribute("aria-current", String(active));
  });
  caption.textContent = `${current + 1} / ${slides.length}`;
  const { image, photo } = slides[current];
  photoInfo.textContent = image.dataset.fallback === "true"
    ? PREVIEW_DESCRIPTION
    : photo.description || "No description available for this photo.";
  photoInfo.hidden = !showInfo;
  infoBtn.setAttribute("aria-pressed", String(showInfo));
  infoBtn.setAttribute("aria-label", showInfo ? "Hide photo information" : "Show photo information");
}

function toggleInfo() {
  showInfo = !showInfo;
  renderSlide();
}

function goTo(index) {
  current = (index + slides.length) % slides.length;
  renderSlide();
  scheduleRotation();
}

function step(offset) {
  goTo(current + offset);
}

function scheduleRotation() {
  clearTimeout(timerId);
  timerId = playing ? setTimeout(() => step(1), ROTATE_INTERVAL_MS) : null;
}

function togglePlay() {
  playing = !playing;
  playIcon.toggleAttribute("hidden", playing);
  pauseIcon.toggleAttribute("hidden", !playing);
  playBtn.setAttribute("aria-label", playing ? "Pause rotation" : "Play rotation");
  scheduleRotation();
}

async function saveDisplayedPhoto() {
  const activeSlide = slides[current].slide;
  const image = activeSlide.querySelector("img");
  if (!image?.src) return;

  saveBtn.disabled = true;
  saveBtn.setAttribute("aria-busy", "true");

  try {
    const response = await fetch(image.src, { mode: "cors" });
    if (!response.ok) throw new Error(`Download failed with status ${response.status}`);

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const type = blob.type;
    const extension = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    link.href = objectUrl;
    link.download = `photo-gallery-${current + 1}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (error) {
    console.error("Unable to save gallery photo:", error);
    const link = document.createElement("a");
    link.href = image.src;
    link.download = `photo-gallery-${current + 1}.jpg`;
    link.target = "_blank";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    saveBtn.disabled = false;
    saveBtn.removeAttribute("aria-busy");
  }
}

function setControlsVisible(visible) {
  if (!visible && controls.contains(document.activeElement)) {
    carousel.focus({ preventScroll: true });
  }
  controls.hidden = !visible;
}

function toggleControls() {
  setControlsVisible(controls.hidden);
}

function cancelPendingTap() {
  if (pendingTap) {
    clearTimeout(pendingTap.timerId);
    pendingTap = null;
  }
}

function handleTouchTap(x, y) {
  if (pendingTap) {
    const nearby = Math.hypot(x - pendingTap.x, y - pendingTap.y) <= DOUBLE_TAP_DISTANCE;
    cancelPendingTap();
    if (nearby) {
      togglePlay();
      return;
    }
    toggleControls();
  }
  // Wait briefly so a double tap changes playback without flashing the controls.
  pendingTap = {
    x,
    y,
    timerId: setTimeout(() => {
      pendingTap = null;
      toggleControls();
    }, DOUBLE_TAP_DELAY),
  };
}

prevBtn.addEventListener("click", () => step(-1));
nextBtn.addEventListener("click", () => step(1));
playBtn.addEventListener("click", togglePlay);
infoBtn.addEventListener("click", toggleInfo);
saveBtn.addEventListener("click", saveDisplayedPhoto);
controls.addEventListener("pointerdown", cancelPendingTap);

track.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  track.setPointerCapture(event.pointerId);
});

track.addEventListener("pointermove", (event) => {
  if (gesture?.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > TAP_SLOP) {
    gesture.moved = true;
    cancelPendingTap();
  }
});

track.addEventListener("pointerup", (event) => {
  if (gesture?.id !== event.pointerId) return;
  const { x, y, moved } = gesture;
  gesture = null;
  const dx = event.clientX - x;
  const dy = event.clientY - y;

  if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
    cancelPendingTap();
    step(dx < 0 ? 1 : -1);
  } else if (moved || Math.hypot(dx, dy) > TAP_SLOP) {
    cancelPendingTap();
  } else if (event.pointerType === "touch") {
    handleTouchTap(event.clientX, event.clientY);
  } else {
    cancelPendingTap();
    toggleControls();
  }
});

function cancelGesture(event) {
  if (gesture?.id !== event.pointerId) return;
  gesture = null;
  cancelPendingTap();
}

track.addEventListener("pointercancel", cancelGesture);
track.addEventListener("lostpointercapture", cancelGesture);

document.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  } else if (event.key === "Escape" && !controls.hidden) {
    cancelPendingTap();
    setControlsVisible(false);
  } else if (event.target === carousel && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    if (event.repeat) return;
    cancelPendingTap();
    toggleControls();
  }
});

renderSlide();
scheduleRotation();
