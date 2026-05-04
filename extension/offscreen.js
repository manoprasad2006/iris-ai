// IRIS OFFSCREEN CORE - ENSEMBLE EDITION
// Optimizations: Async parallel model loading, parallel inference, zero-copy buffers

let session1 = null;
let session2 = null;
let modelLoadPromise = null;

const DB_NAME = 'iris-cache';
const MODEL1_KEY = 'siglip_ateeqq_v1';
const MODEL2_KEY = 'siglip_prithiv_v1';

function openDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = e => e.target.result.createObjectStore('models');
        req.onsuccess = e => resolve(e.target.result);
        req.onerror = () => reject(req.error);
    });
}

async function getFromCache(key) {
    try {
        const db = await openDB();
        return new Promise((resolve) => {
            const tx = db.transaction('models', 'readonly');
            const req = tx.objectStore('models').get(key);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch { return null; }
}

async function saveToCache(key, bytes) {
    try {
        const db = await openDB();
        const tx = db.transaction('models', 'readwrite');
        tx.objectStore('models').put(bytes, key);
    } catch (e) { console.warn("IRIS: Cache write failed", e); }
}

async function initModel() {
    if (session1 && session2) return;
    if (modelLoadPromise) return modelLoadPromise;

    modelLoadPromise = (async () => {
        try {
            console.log("--- 🕵️ IRIS: ENSEMBLE ENGINE STARTING ---");

            const loadSession = async (key, fileName) => {
                let bytes = await getFromCache(key);
                if (!bytes) {
                    console.log(`📦 IRIS: Downloading ${fileName} (this may take a minute)...`);
                    const res = await fetch(chrome.runtime.getURL(fileName), { cache: 'force-cache' });
                    if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
                    bytes = await res.arrayBuffer();
                    console.log(`✅ IRIS: Downloaded ${fileName} (${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB)`);
                    saveToCache(key, bytes);
                } else {
                    console.log(`⚡ IRIS: Loaded ${fileName} from cache`);
                }
                
                return await ort.InferenceSession.create(bytes, {
                    executionProviders: ['wasm'],
                    graphOptimizationLevel: 'all',
                    enableCpuMemArena: true,
                    enableMemPattern: true,
                    intraOpNumThreads: 1, // ✅ Set to 1 per model to prevent thread thrashing
                    interOpNumThreads: 1,
                });
            };

            // Load both models in parallel
            [session1, session2] = await Promise.all([
                loadSession(MODEL1_KEY, 'ai_detector_quant.onnx'),
                loadSession(MODEL2_KEY, 'deepfake_v1_quant.onnx')
            ]);

            console.log(`✅ IRIS: Both models initialized.`);

            // Warmup sequentially to avoid WASM global lock conflicts
            console.log("🔥 IRIS: Warming up engines...");
            const dummy1 = new ort.Tensor('float32', new Float32Array(3 * 224 * 224).fill(0.5), [1, 3, 224, 224]);
            const out1 = await session1.run({ [session1.inputNames[0]]: dummy1 });
            dummy1.dispose();
            for (const k in out1) out1[k].dispose();

            const dummy2 = new ort.Tensor('float32', new Float32Array(3 * 224 * 224).fill(0.5), [1, 3, 224, 224]);
            const out2 = await session2.run({ [session2.inputNames[0]]: dummy2 });
            dummy2.dispose();
            for (const k in out2) out2[k].dispose();

            console.log("✨ IRIS: SYSTEM READY.");
        } catch (e) {
            console.error("IRIS: ❌ Init failed:", e);
            modelLoadPromise = null;
            session1 = null;
            session2 = null;
        }
    })();
    return modelLoadPromise;
}

initModel();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.target === 'offscreen' && request.action === 'classify_url') {
        handleClassifyUrl(request.url).then(sendResponse);
        return true;
    }
});

let inferenceQueue = Promise.resolve();
function enqueueInference(fn) {
    const next = inferenceQueue.then(fn);
    inferenceQueue = next.catch(() => {});
    return next;
}

const IMG_SIZE = 224;
const N = IMG_SIZE * IMG_SIZE;
const floatBuffer = new Float32Array(3 * N);
const sharedCanvas = new OffscreenCanvas(IMG_SIZE, IMG_SIZE);
const sharedCtx = sharedCanvas.getContext('2d', { alpha: false, desynchronized: true, willReadFrequently: true });

async function getImagePixels(url) {
    try {
        const res = await fetch(url, { mode: 'cors', cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const bitmap = await createImageBitmap(blob, {
            resizeWidth: IMG_SIZE,
            resizeHeight: IMG_SIZE,
            resizeQuality: 'medium' // User requested 'medium' for better detail
        });
        sharedCtx.drawImage(bitmap, 0, 0, IMG_SIZE, IMG_SIZE);
        bitmap.close();
        const { data } = sharedCtx.getImageData(0, 0, IMG_SIZE, IMG_SIZE);
        for (let i = 0; i < N; i++) {
            const px = i << 2;
            floatBuffer[i] = (data[px] / 127.5) - 1.0;
            floatBuffer[N + i] = (data[px + 1] / 127.5) - 1.0;
            floatBuffer[2 * N + i] = (data[px + 2] / 127.5) - 1.0;
        }
        return floatBuffer;
    } catch (e) { throw new Error(`Image load failed: ${e.message}`); }
}

async function handleClassifyUrl(url) {
    await initModel();
    if (!session1 || !session2) return { error: 'Engines not ready' };

    return enqueueInference(async () => {
        let inputTensor = null;
        try {
            const floatData = await getImagePixels(url);
            inputTensor = new ort.Tensor('float32', floatData, [1, 3, IMG_SIZE, IMG_SIZE]);

            const t0 = performance.now();
            // Run both models sequentially to prevent "Session already started" errors
            const res1 = await session1.run({ [session1.inputNames[0]]: inputTensor });
            const res2 = await session2.run({ [session2.inputNames[0]]: inputTensor });
            const duration = (performance.now() - t0).toFixed(1);

            const out1 = res1[session1.outputNames[0]].data;
            const out2 = res2[session2.outputNames[0]].data;

            // Simple Ensemble: Average
            const aiScore = (out1[0] + out2[0]) / 2;
            const humScore = (out1[1] + out2[1]) / 2;

            // Confidence thresholding
            const diff = Math.abs(aiScore - humScore);
            const result = diff < 0.15 ? 'uncertain' : (aiScore > humScore ? 'ai' : 'real');

            console.log(`📡 IRIS [${duration}ms] Ensemble Result: ${result} (AI: ${aiScore.toFixed(2)}, Hum: ${humScore.toFixed(2)}, Diff: ${diff.toFixed(2)})`);

            // Cleanup results
            for (const k in res1) res1[k].dispose();
            for (const k in res2) res2[k].dispose();

            return {
                result,
                aiConfidence: aiScore.toFixed(3),
                humConfidence: humScore.toFixed(3),
                inferenceMs: duration
            };
        } catch (e) {
            console.error("IRIS: ❌ Scan failed:", e);
            return { error: e.message };
        } finally {
            inputTensor?.dispose();
        }
    });
}