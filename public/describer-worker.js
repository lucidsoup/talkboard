// On-device photo describer. Runs the Florence-2 vision model in the browser
// (WebGPU when available, otherwise WebAssembly). The model downloads once,
// is cached by the browser, and then works offline at no cost per photo.
import {
    AutoProcessor,
    Florence2ForConditionalGeneration,
    RawImage,
    env,
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";

env.allowLocalModels = false; // always fetch from the Hugging Face hub (then cache)

const MODEL_ID = "onnx-community/Florence-2-base-ft";
let loading = null;

async function pickBackend() {
    try {
        const adapter = await navigator.gpu?.requestAdapter();
        if (adapter) return { device: "webgpu", fp16: adapter.features.has("shader-f16") };
    } catch { /* fall through to WebAssembly */ }
    return { device: "wasm", fp16: false };
}

// Report one combined download percentage across all model files.
function makeProgressReporter() {
    const files = new Map();
    return (p) => {
        if (p.status !== "progress" || !p.total) return;
        files.set(p.file, { loaded: p.loaded, total: p.total });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        self.postMessage({ type: "progress", loaded, total });
    };
}

function load() {
    loading ??= (async () => {
        const { device, fp16 } = await pickBackend();
        // One-time download: ~360 MB on the GPU path (fast, a few seconds per photo),
        // ~280 MB on the CPU fallback (slower). Smaller q4f16 mixes fail on WebGPU.
        const dtype = device === "webgpu" && fp16
            ? { embed_tokens: "fp16", vision_encoder: "fp16", encoder_model: "q4", decoder_model_merged: "q4" }
            : "q8";
        const progress_callback = makeProgressReporter();
        const [model, processor] = await Promise.all([
            Florence2ForConditionalGeneration.from_pretrained(MODEL_ID, { dtype, device, progress_callback }),
            AutoProcessor.from_pretrained(MODEL_ID, { progress_callback }),
        ]);
        return { model, processor, device };
    })();
    // Allow a retry after a failed download.
    loading.catch(() => { loading = null; });
    return loading;
}

async function runTask(model, processor, image, task) {
    const prompts = processor.construct_prompts(task);
    const inputs = await processor(image, prompts);
    const ids = await model.generate({ ...inputs, max_new_tokens: 256 });
    const text = processor.batch_decode(ids, { skip_special_tokens: false })[0];
    return processor.post_process_generation(text, task, image.size)[task];
}

// Read text line by line (so separate lines aren't run together when spoken).
async function readText(model, processor, image) {
    const result = await runTask(model, processor, image, "<OCR_WITH_REGION>");
    const lines = (result?.labels ?? [])
        .map((l) => l.replace(/<\/?s>/g, "").trim())
        .filter(Boolean);
    return lines.join(". ");
}

self.addEventListener("message", async ({ data }) => {
    try {
        if (data.type === "load") {
            const { device } = await load();
            self.postMessage({ type: "ready", device });
        } else if (data.type === "describe") {
            const { model, processor } = await load();
            const image = await RawImage.fromBlob(data.blob);
            const caption = String(await runTask(model, processor, image, "<MORE_DETAILED_CAPTION>") ?? "").trim();
            const text = await readText(model, processor, image);
            self.postMessage({ type: "result", id: data.id, caption, text });
        }
    } catch (err) {
        self.postMessage({ type: "error", id: data.id, message: String(err?.message ?? err) });
    }
});
