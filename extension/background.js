// IRIS BACKGROUND SERVICE - STABILITY EDITION
let creating = null;

async function setupOffscreen() {
    const offscreenUrl = chrome.runtime.getURL('offscreen.html');
    const existing = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [offscreenUrl]
    });
    if (existing.length > 0) return;

    if (!creating) {
        creating = chrome.offscreen.createDocument({
            url: 'offscreen.html',
            reasons: ['DOM_PARSER', 'LOCAL_STORAGE'],
            justification: 'In-browser AI inference and model caching'
        }).finally(() => { creating = null; });
    }
    await creating;
}

// --- 🚦 Strict Queue (Prevents Parallel Conflicts) ---
const queue = [];
let isProcessing = false;

async function addToQueue(url) {
    return new Promise((resolve) => {
        queue.push({ url, resolve });
        processNext();
    });
}

async function processNext() {
    // ONLY ONE AT A TIME - This avoids "Session already started" errors
    if (isProcessing || queue.length === 0) return;
    
    isProcessing = true;
    const { url, resolve } = queue.shift();
    
    try {
        await setupOffscreen();
        const response = await chrome.runtime.sendMessage({
            target: 'offscreen',
            action: 'classify_url',
            url: url
        });
        resolve(response);
    } catch (e) {
        console.error("Background: Queue error", e);
        resolve({ error: 'system_busy' });
    } finally {
        isProcessing = false;
        // Small delay to let the engine "breathe" between images
        setTimeout(processNext, 50); 
    }
}

// Listen for scan requests
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'classify_url') {
        addToQueue(request.url).then(sendResponse);
        return true; 
    }
});
