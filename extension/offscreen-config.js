// IRIS OFFSCREEN CONFIGURATION - SPEED OPTIMIZED
console.log("🏎️ IRIS: Powering up engines...");

window.ort = {
    env: {
        wasm: {
            numThreads: Math.min(navigator.hardwareConcurrency ?? 4, 4),
            simd: true,
            proxy: false,
            wasmPaths: chrome.runtime.getURL('lib/')
        }
    }
};

console.log(`✅ IRIS: ${window.ort.env.wasm.numThreads}-Core SIMD Enabled.`);
