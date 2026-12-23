// TalkBoard — tap-to-speak board, typing-to-speech, and photo descriptions.
// Everything except photo descriptions works offline once the app has loaded once.

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
// Default phrase boards. Each phrase: [emoji, label, (optional) text to speak]
// ---------------------------------------------------------------------------
const DEFAULT_CATEGORIES = [
    { id: "basics", name: "Basics", phrases: [
        ["👍", "Yes"], ["👎", "No"], ["🙏", "Please"], ["😊", "Thank you"],
        ["👋", "Hello"], ["🚪", "Goodbye"], ["🆘", "Help me", "Help me, please."],
        ["✋", "Stop"], ["⏳", "Wait", "Please wait."], ["🤷", "I don't know"],
        ["🤔", "Maybe"], ["🔁", "Again", "Again, please."],
    ]},
    { id: "needs", name: "Needs", phrases: [
        ["🍽️", "Hungry", "I'm hungry."], ["🥤", "Thirsty", "I'm thirsty."],
        ["🚻", "Bathroom", "I need to use the bathroom."], ["😴", "Tired", "I'm tired."],
        ["🤕", "Pain", "I'm in pain."], ["💊", "Medicine", "I need my medicine."],
        ["🥵", "Too hot", "I'm too hot."], ["🥶", "Too cold", "I'm too cold."],
        ["🚶", "Go outside", "I want to go outside."], ["📞", "Call someone", "Please call someone for me."],
        ["⏸️", "Break", "I need a break."], ["🔉", "Too loud", "It's too loud. Please turn it down."],
    ]},
    { id: "feelings", name: "Feelings", phrases: [
        ["😀", "Happy", "I feel happy."], ["😢", "Sad", "I feel sad."],
        ["😠", "Angry", "I feel angry."], ["😨", "Scared", "I feel scared."],
        ["😤", "Frustrated", "I feel frustrated."], ["🤩", "Excited", "I'm excited!"],
        ["🥱", "Bored", "I'm bored."], ["🤢", "Sick", "I feel sick."],
        ["🙂", "Okay", "I'm okay."], ["❤️", "I love you"],
    ]},
    { id: "questions", name: "Questions", phrases: [
        ["❓", "What?"], ["📍", "Where?"], ["🕒", "When?"], ["🧑", "Who?"], ["🤨", "Why?"],
        ["🙂", "How are you?"], ["⌚", "What time is it?"],
        ["👂", "Repeat that?", "Can you repeat that, please?"],
        ["🤝", "Can you help?", "Can you help me, please?"],
        ["👉", "Can I have that?", "Can I have that, please?"],
    ]},
    { id: "chat", name: "Chat", phrases: [
        ["🤝", "Nice to meet you"],
        ["📱", "I use this app", "I use this app to talk. Please give me time to answer."],
        ["🐢", "Speak slowly", "Please speak slowly."], ["⏱️", "One moment", "Give me a moment, please."],
        ["✅", "Yes please"], ["❌", "No thank you"],
        ["👌", "I agree"], ["🙅", "I disagree"], ["😂", "That's funny!"], ["👏", "Great job!"],
    ]},
];
const MY_CATEGORY = { id: "mine", name: "★ My phrases" };

// ---------------------------------------------------------------------------
// Persistent settings (localStorage — stays on this device only)
// ---------------------------------------------------------------------------
const store = {
    get(key, fallback) {
        try {
            const v = localStorage.getItem("talkboard." + key);
            return v === null ? fallback : JSON.parse(v);
        } catch { return fallback; }
    },
    set(key, value) { localStorage.setItem("talkboard." + key, JSON.stringify(value)); },
    remove(key) { localStorage.removeItem("talkboard." + key); },
};

const state = {
    category: store.get("category", "basics"),
    myPhrases: store.get("myPhrases", []),      // [{emoji, label, say}]
    history: store.get("history", []),          // recently typed phrases
    voiceURI: store.get("voiceURI", ""),
    rate: store.get("rate", 1),
    size: store.get("size", "medium"),
    contrast: store.get("contrast", false),
    sentenceMode: store.get("sentenceMode", false),
    autoSpeak: store.get("autoSpeak", true),
    editing: false,
    sentence: [],
    lastDescription: "",
    photo: null,                                // {data, mediaType}
};

// ---------------------------------------------------------------------------
// Speech (built into every modern browser, works offline with system voices)
// ---------------------------------------------------------------------------
const synth = window.speechSynthesis;
let voices = [];

function loadVoices() {
    if (!synth) return;
    voices = synth.getVoices();
    const select = $("voiceSelect");
    select.innerHTML = "";
    const def = new Option("System default", "");
    select.add(def);
    // Put the user's language first, then the rest alphabetically.
    const lang = (navigator.language || "en").slice(0, 2);
    const sorted = [...voices].sort((a, b) => {
        const am = a.lang.startsWith(lang) ? 0 : 1;
        const bm = b.lang.startsWith(lang) ? 0 : 1;
        return am - bm || a.name.localeCompare(b.name);
    });
    for (const v of sorted) select.add(new Option(`${v.name} (${v.lang})`, v.voiceURI));
    select.value = state.voiceURI;
}

function speak(text) {
    if (!text) return;
    if (!synth) {
        alert("Speech isn't supported in this browser. Text: " + text);
        return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = voices.find((v) => v.voiceURI === state.voiceURI);
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = state.rate;
    synth.speak(u);
}

// iOS Safari only allows speech that starts from a user gesture. Speaking an
// empty utterance on the first tap "unlocks" it so later async speech (photo
// descriptions) can play.
let speechUnlocked = false;
document.addEventListener("pointerdown", () => {
    if (speechUnlocked || !synth) return;
    speechUnlocked = true;
    synth.speak(new SpeechSynthesisUtterance(""));
}, { once: false, capture: true });

// ---------------------------------------------------------------------------
// Talk board
// ---------------------------------------------------------------------------
function allCategories() {
    return [...DEFAULT_CATEGORIES, MY_CATEGORY];
}

function renderCategories() {
    const list = $("categoryList");
    list.innerHTML = "";
    for (const cat of allCategories()) {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "tab");
        b.textContent = cat.name;
        b.setAttribute("aria-selected", String(cat.id === state.category));
        b.addEventListener("click", () => {
            state.category = cat.id;
            store.set("category", cat.id);
            renderCategories();
            renderBoard();
        });
        list.append(b);
    }
}

function currentPhrases() {
    if (state.category === "mine") return state.myPhrases;
    const cat = DEFAULT_CATEGORIES.find((c) => c.id === state.category) ?? DEFAULT_CATEGORIES[0];
    return cat.phrases.map(([emoji, label, say]) => ({ emoji, label, say: say ?? label }));
}

function renderBoard() {
    const isMine = state.category === "mine";
    $("addPhrase").hidden = !isMine;
    $("editToggle").hidden = !isMine;
    $("editHint").hidden = !(isMine && state.editing);

    const board = $("board");
    board.innerHTML = "";
    const phrases = currentPhrases();

    if (isMine && phrases.length === 0) {
        const p = document.createElement("p");
        p.className = "hint";
        p.textContent = "No phrases yet. Tap “+ Add phrase”, or type something in the Type tab and tap “Save as button”.";
        board.append(p);
        return;
    }

    phrases.forEach((ph, index) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "phrase" + (isMine && state.editing ? " deletable" : "");
        const emoji = document.createElement("span");
        emoji.className = "emoji";
        emoji.textContent = ph.emoji || "💬";
        emoji.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.textContent = ph.label;
        b.append(emoji, label);
        // Screen readers announce the spoken text, not the emoji.
        b.setAttribute("aria-label", isMine && state.editing ? `Delete ${ph.label}` : ph.say);
        b.addEventListener("click", () => onPhraseTap(ph, index, b));
        board.append(b);
    });
}

function onPhraseTap(ph, index, el) {
    if (state.category === "mine" && state.editing) {
        if (confirm(`Delete “${ph.label}”?`)) {
            state.myPhrases.splice(index, 1);
            store.set("myPhrases", state.myPhrases);
            renderBoard();
        }
        return;
    }
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 250);

    if (state.sentenceMode) {
        state.sentence.push(ph.say);
        renderSentence();
        speak(ph.label);
    } else {
        speak(ph.say);
    }
}

function addMyPhrase(label, say, emoji = "💬") {
    label = label.trim();
    if (!label) return;
    state.myPhrases.push({ emoji, label: label.length > 40 ? label.slice(0, 40) + "…" : label, say: (say || label).trim() });
    store.set("myPhrases", state.myPhrases);
}

$("addPhrase").addEventListener("click", () => {
    const say = prompt("What should this button say?");
    if (!say) return;
    const label = prompt("Short label for the button (leave blank to use the same text):", "") || say;
    const emoji = prompt("Optional emoji or symbol for the button:", "💬") || "💬";
    addMyPhrase(label, say, emoji);
    renderBoard();
});

$("editToggle").addEventListener("click", () => {
    state.editing = !state.editing;
    $("editToggle").setAttribute("aria-pressed", String(state.editing));
    $("editToggle").textContent = state.editing ? "Done editing" : "Edit my phrases";
    renderBoard();
});

// ---------------------------------------------------------------------------
// Sentence builder
// ---------------------------------------------------------------------------
function renderSentence() {
    $("sentence").textContent = state.sentence.join(" ");
}
// The sentence bar belongs to the Talk board, so only show it there.
function applySentenceMode() {
    const show = state.sentenceMode && store.get("tab", "talk") === "talk";
    $("sentenceBar").hidden = !show;
    document.body.classList.toggle("has-sentence-bar", show);
}
$("sentenceSpeak").addEventListener("click", () => speak(state.sentence.join(" ")));
$("sentenceBack").addEventListener("click", () => { state.sentence.pop(); renderSentence(); });
$("sentenceClear").addEventListener("click", () => { state.sentence = []; renderSentence(); });

// ---------------------------------------------------------------------------
// Type tab
// ---------------------------------------------------------------------------
function renderHistory() {
    const ul = $("history");
    ul.innerHTML = "";
    if (state.history.length === 0) {
        const li = document.createElement("li");
        li.className = "hint";
        li.textContent = "Nothing yet.";
        ul.append(li);
        return;
    }
    for (const text of state.history) {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "secondary";
        b.textContent = text;
        b.setAttribute("aria-label", `Say again: ${text}`);
        b.addEventListener("click", () => speak(text));
        li.append(b);
        ul.append(li);
    }
}

function rememberTyped(text) {
    state.history = [text, ...state.history.filter((t) => t !== text)].slice(0, 15);
    store.set("history", state.history);
    renderHistory();
}

$("speakTyped").addEventListener("click", () => {
    const text = $("typeBox").value.trim();
    if (!text) return;
    speak(text);
    rememberTyped(text);
});
$("typeBox").addEventListener("keydown", (e) => {
    // Enter speaks; Shift+Enter makes a new line.
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("speakTyped").click();
    }
});
$("clearTyped").addEventListener("click", () => { $("typeBox").value = ""; $("typeBox").focus(); });
$("saveTyped").addEventListener("click", () => {
    const text = $("typeBox").value.trim();
    if (!text) return;
    addMyPhrase(text, text);
    alert("Saved to ★ My phrases.");
});
$("showTyped").addEventListener("click", () => {
    const text = $("typeBox").value.trim();
    if (!text) return;
    $("bigTextContent").textContent = text;
    $("bigText").hidden = false;
    $("bigTextClose").focus();
});
$("bigTextClose").addEventListener("click", () => { $("bigText").hidden = true; });

// ---------------------------------------------------------------------------
// Describe tab — describes photos ON THE DEVICE with a small vision model
// (no server, no per-photo cost, works offline after a one-time download).
// ---------------------------------------------------------------------------
const MODEL_DOWNLOAD_MB = 350; // approximate one-time download (280–360 MB by device)

let describer = null;          // the Web Worker running the model
let describerReady = null;     // Promise that resolves once the model is loaded
let nextRequestId = 0;
const pendingRequests = new Map();

function getDescriber() {
    if (describer) return describer;
    describer = new Worker("describer-worker.js", { type: "module" });
    describer.addEventListener("message", ({ data }) => {
        if (data.type === "progress") {
            // Files are discovered one by one, so show MB rather than a jumpy percentage.
            const mb = Math.round(data.loaded / 1e6);
            setStatus(`Downloading photo describer… ${mb} of about ${MODEL_DOWNLOAD_MB} MB (one time only)`);
        } else if (data.type === "result" || data.type === "error") {
            pendingRequests.get(data.id)?.(data);
            pendingRequests.delete(data.id);
        }
    });
    return describer;
}

// Load the model, resolving when the worker reports "ready".
function loadDescriber() {
    describerReady ??= new Promise((resolve, reject) => {
        const worker = getDescriber();
        const onMessage = ({ data }) => {
            if (data.type === "ready") {
                worker.removeEventListener("message", onMessage);
                store.set("describerDownloaded", true);
                resolve();
            } else if (data.type === "error" && data.id === undefined) {
                worker.removeEventListener("message", onMessage);
                describerReady = null; // allow retry
                reject(new Error(data.message));
            }
        };
        worker.addEventListener("message", onMessage);
        worker.postMessage({ type: "load" });
    });
    return describerReady;
}

function runDescriber(blob) {
    const id = nextRequestId++;
    return new Promise((resolve) => {
        pendingRequests.set(id, resolve);
        getDescriber().postMessage({ type: "describe", id, blob });
    });
}

// Turn the model's caption + OCR output into something pleasant to hear.
function composeDescription(caption, text) {
    let out = caption.replace(/^the image (shows|is)\s*/i, "").trim();
    if (out) out = out[0].toUpperCase() + out.slice(1);
    // With no real text in the photo, the reader returns junk like "0.0.1.0-0.00";
    // only speak it if it contains actual words.
    const cleaned = text.replace(/\s+/g, " ").trim();
    if (/\p{L}{2,}/u.test(cleaned)) {
        out += `${out ? "\n\n" : ""}Text in the photo: ${cleaned}`;
    }
    return out || "Sorry, I couldn't make out this photo. Try again with more light, holding the camera steady.";
}

// Shrink photos before processing: phone photos are huge, the model uses 768px.
async function prepareImage(file) {
    const MAX = 1024;
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return { dataUrl, blob };
}

function setStatus(text) { $("describeStatus").textContent = text; }

$("photoInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("description").textContent = "";
    setStatus("Preparing photo…");
    try {
        state.photo = await prepareImage(file);
        $("preview").src = state.photo.dataUrl;
        $("preview").alt = "The photo you chose";
        $("preview").hidden = false;
        $("describeBtn").disabled = false;
        // Most users want the description straight away.
        describePhoto();
    } catch (err) {
        console.error(err);
        setStatus("Couldn't open that photo. Please try another one.");
        speak("Couldn't open that photo. Please try another one.");
    } finally {
        e.target.value = ""; // allow choosing the same file again
    }
});

$("describeBtn").addEventListener("click", () => describePhoto());
$("repeatBtn").addEventListener("click", () => speak(state.lastDescription));
let describing = false;

async function describePhoto() {
    if (!state.photo || describing) return;

    const downloaded = store.get("describerDownloaded", false);
    if (!downloaded) {
        if (!navigator.onLine) {
            showError("The photo describer needs a one-time download. Please connect to the internet and try again.");
            return;
        }
        const ok = confirm(
            `Photo descriptions run privately on this device. They need a one-time download of about ` +
            `${MODEL_DOWNLOAD_MB} MB (Wi-Fi recommended). After that they work offline and are free. Download now?`
        );
        if (!ok) { setStatus(""); return; }
    }

    describing = true;
    $("describeBtn").disabled = true;
    try {
        setStatus(downloaded ? "Getting ready…" : "Downloading photo describer… (one time only)");
        await loadDescriber();
        setStatus("Describing photo, please wait…");
        if (state.autoSpeak) speak("Describing photo, please wait.");
        const result = await runDescriber(state.photo.blob);
        if (result.type === "error") throw new Error(result.message);
        showDescription(composeDescription(result.caption, result.text));
    } catch (err) {
        console.error(err);
        showError(navigator.onLine
            ? "Something went wrong describing the photo. Please try again."
            : "Couldn't finish downloading the photo describer. Please connect to the internet and try again.");
    } finally {
        describing = false;
        $("describeBtn").disabled = !state.photo;
    }
}

function showDescription(text) {
    state.lastDescription = text;
    setStatus("");
    $("description").textContent = text;
    $("repeatBtn").disabled = false;
    if (state.autoSpeak) speak(text);
    $("description").focus();
}

function showError(msg) {
    setStatus(msg);
    speak(msg);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function applyDisplay() {
    document.body.dataset.size = state.size;
    document.body.classList.toggle("contrast", state.contrast);
    const dark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
    document.querySelector('meta[name="theme-color"]').content = state.contrast ? "#000000" : (dark ? "#0d0618" : "#1f4fd1");
}

$("voiceSelect").addEventListener("change", (e) => { state.voiceURI = e.target.value; store.set("voiceURI", state.voiceURI); });
$("rateRange").value = state.rate;
$("rateValue").textContent = Number(state.rate).toFixed(1);
$("rateRange").addEventListener("input", (e) => {
    state.rate = Number(e.target.value);
    $("rateValue").textContent = state.rate.toFixed(1);
    store.set("rate", state.rate);
});
$("testVoice").addEventListener("click", () => speak("Hello! This is how I sound."));

$("sizeSelect").value = state.size;
$("sizeSelect").addEventListener("change", (e) => { state.size = e.target.value; store.set("size", state.size); applyDisplay(); });

$("contrastToggle").checked = state.contrast;
$("contrastToggle").addEventListener("change", (e) => { state.contrast = e.target.checked; store.set("contrast", state.contrast); applyDisplay(); });

$("addToSentence").checked = state.sentenceMode;
$("addToSentence").addEventListener("change", (e) => {
    state.sentenceMode = e.target.checked;
    store.set("sentenceMode", state.sentenceMode);
    applySentenceMode();
});

$("autoSpeak").checked = state.autoSpeak;
$("autoSpeak").addEventListener("change", (e) => { state.autoSpeak = e.target.checked; store.set("autoSpeak", state.autoSpeak); });

// Older versions stored a user-entered API key on the device; remove it.
store.remove("apiKey");

$("resetPhrases").addEventListener("click", () => {
    if (!confirm("Delete all of your own phrases? This can't be undone.")) return;
    state.myPhrases = [];
    store.set("myPhrases", []);
    renderBoard();
});

$("stopSpeaking").addEventListener("click", () => synth?.cancel());

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
function showTab(name) {
    document.querySelectorAll(".tabbar [role=tab]").forEach((t) => {
        t.setAttribute("aria-selected", String(t.dataset.tab === name));
    });
    document.querySelectorAll(".view").forEach((v) => { v.hidden = v.dataset.view !== name; });
    if (name === "talk") renderBoard();
    if (name === "type") renderHistory();
    store.set("tab", name);
    applySentenceMode();
}
document.querySelectorAll(".tabbar [role=tab]").forEach((t) => {
    t.addEventListener("click", () => showTab(t.dataset.tab));
});

// ---------------------------------------------------------------------------
// Install prompt + offline support
// ---------------------------------------------------------------------------
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    $("installBtn").hidden = false;
});
$("installBtn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $("installBtn").hidden = true;
});

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("Service worker not registered:", err));
}

// ---------------------------------------------------------------------------
// Start up
// ---------------------------------------------------------------------------
applyDisplay();
applySentenceMode();
renderCategories();
renderBoard();
renderHistory();
showTab(store.get("tab", "talk"));
if (synth) {
    loadVoices();
    synth.addEventListener?.("voiceschanged", loadVoices);
}
