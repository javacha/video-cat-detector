const video = document.getElementById("video");
const overlay = document.getElementById("overlay");
const octx = overlay.getContext("2d");

const canvas = document.getElementById("hiddenCanvas");
const ctx = canvas.getContext("2d", {
    willReadFrequently: true
});

const videoInput = document.getElementById("videoInput");
const thresholdInput = document.getElementById("threshold");
const thresholdValue = document.getElementById("thresholdValue");
const eventsTable = document.getElementById("eventsTable");

const eventIndicator = document.getElementById("eventIndicator");
let indicatorTimeout = null;

/* ---------------------------
   STATE
----------------------------*/
let previousFrame = null;
let events = [];

let roiMode = false;
let roi = null;

let isDrawing = false;
let startX = 0;
let startY = 0;

let consecutiveHits = 0;
let eventActive = false;

const REQUIRED_FRAMES = 3;

/* ---------------------------
   LOAD VIDEO
----------------------------*/
videoInput.addEventListener("change", (e) => {

    const file = e.target.files[0];
    if (!file) return;

    video.src = URL.createObjectURL(file);
});

/* ---------------------------
   THRESHOLD UI
----------------------------*/
thresholdInput.addEventListener("input", () => {
    thresholdValue.innerText = thresholdInput.value;
});

/* ---------------------------
   SET CANVAS SIZE
----------------------------*/
video.addEventListener("loadedmetadata", () => {

    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;

    overlay.style.width = video.clientWidth + "px";
    overlay.style.height = video.clientHeight + "px";
});

/* ---------------------------
   ROI MODE BUTTON
----------------------------*/
document.getElementById("roiBtn").addEventListener("click", () => {

    roiMode = true;
    overlay.style.pointerEvents = "auto";

    alert("Modo ROI activado: dibujá sobre el video");
});

/* ---------------------------
   ROI DRAW
----------------------------*/
overlay.addEventListener("pointerdown", (e) => {

    if (!roiMode) return;

    const rect = overlay.getBoundingClientRect();

    const scaleX = overlay.width / rect.width;
    const scaleY = overlay.height / rect.height;

    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    isDrawing = true;
});

overlay.addEventListener("pointermove", (e) => {

    if (!roiMode || !isDrawing) return;

    const rect = overlay.getBoundingClientRect();

    const scaleX = overlay.width / rect.width;
    const scaleY = overlay.height / rect.height;

    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    drawROI(startX, startY, x, y);
});

overlay.addEventListener("pointerup", () => {

    if (!roiMode) return;

    isDrawing = false;
    roiMode = false;

    overlay.style.pointerEvents = "none";

    console.log("ROI definido:", roi);
});

function drawROI(x1, y1, x2, y2) {

    octx.clearRect(0, 0, overlay.width, overlay.height);

    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);

    roi = { x, y, w, h };

    octx.strokeStyle = "red";
    octx.lineWidth = 2;
    octx.strokeRect(x, y, w, h);
}

/* ---------------------------
   ANALYSIS LOOP
----------------------------*/
document.getElementById("analyzeBtn").addEventListener("click", async () => {

    if (!roi) {
        alert("Definí ROI primero");
        return;
    }

    events = [];
    eventsTable.innerHTML = "";

    const fps = 3;
    const duration = video.duration;

    video.pause();
    previousFrame = null;

    consecutiveHits = 0;
    eventActive = false;

    for (let t = 0; t < duration; t += 1 / fps) {

        video.currentTime = t;

        await waitSeeked();
        await waitFrame();
        await delay(30);

        const movement = processFrame();

        const threshold = Number(thresholdInput.value);

        if (movement > threshold) {

            consecutiveHits++;

            if (consecutiveHits === REQUIRED_FRAMES && !eventActive) {

                eventActive = true;
            
                addEvent(t, movement);
            
                showEventIndicator(); // 👈 NUEVO
            
                console.log("EVENTO DETECTADO");
            }

        } else {

            consecutiveHits = 0;
            eventActive = false;
        }
    }

    console.log("ANÁLISIS TERMINADO");
});

/* ---------------------------
   FRAME PROCESSING
----------------------------*/
function processFrame() {

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const frame = ctx.getImageData(
        roi.x,
        roi.y,
        roi.w,
        roi.h
    );

    let movement = 0;

    if (previousFrame) {
        movement = compareFrames(previousFrame.data, frame.data);
    }

    previousFrame = frame;

    console.log("movement:", movement);

    return movement;
}

/* ---------------------------
   FRAME COMPARE (NORMALIZED 0-1)
----------------------------*/
function compareFrames(a, b) {

    let diff = 0;
    let total = 0;

    for (let i = 0; i < a.length; i += 4) {

        const d =
            Math.abs(a[i] - b[i]) +
            Math.abs(a[i + 1] - b[i + 1]) +
            Math.abs(a[i + 2] - b[i + 2]);

        diff += d;
        total += 255 * 3;
    }

    return diff / total;
}

/* ---------------------------
   EVENT HANDLING
----------------------------*/
function addEvent(time, movement) {

    const event = {
        time: formatTime(time),
        movement: movement.toFixed(3)
    };

    events.push(event);

    const row = document.createElement("tr");

    row.innerHTML = `
        <td>${event.time}</td>
        <td>${event.movement}</td>
    `;

    eventsTable.appendChild(row);
}

/* ---------------------------
   TIME FORMAT
----------------------------*/
function formatTime(seconds) {

    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);

    return String(min).padStart(2, "0") +
           ":" +
           String(sec).padStart(2, "0");
}

/* ---------------------------
   WAIT HELPERS
----------------------------*/
function waitSeeked() {
    return new Promise(resolve => {
        const handler = () => {
            video.removeEventListener("seeked", handler);
            resolve();
        };
        video.addEventListener("seeked", handler);
    });
}

function waitFrame() {
    return new Promise(r => requestAnimationFrame(r));
}

function delay(ms) {
    return new Promise(r => setTimeout(r, ms));
}


function showEventIndicator() {

    eventIndicator.style.display = "inline";

    if (indicatorTimeout) {
        clearTimeout(indicatorTimeout);
    }

    indicatorTimeout = setTimeout(() => {
        eventIndicator.style.display = "none";
    }, 500);
}


/* ---------------------------
   CSV EXPORT
----------------------------*/
document.getElementById("exportBtn").addEventListener("click", () => {

    let csv = "time,movement\n";

    events.forEach(e => {
        csv += `${e.time},${e.movement}\n`;
    });

    const blob = new Blob([csv], { type: "text/csv" });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "events.csv";
    a.click();
});