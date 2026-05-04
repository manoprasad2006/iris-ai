// IRIS CONTENT SCRIPT - SCROLL-OPTIMIZED AUTO-SCANNER
console.log("🔍 IRIS-AI: Auto-Scanner Active...");

const MIN_SIZE = 100;
const processedSrcs = new Set();
const elementLabels = new WeakMap();

// 1. Intersection Observer: Triggers scan when element enters screen
const scrollObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            scanElement(entry.target);
        }
    });
}, { threshold: 0.1 });

function scanElement(el) {
    const src = el.src || el.currentSrc || el.getAttribute('poster');
    if (!src || processedSrcs.has(src)) return;
    
    // Size check
    const isBigEnough = (el.naturalWidth || el.width || el.videoWidth || 101) >= MIN_SIZE;
    if (!isBigEnough) return;
    
    if (!src.startsWith('http') && !src.startsWith('data') && !src.startsWith('blob')) return;

    processClassification(el, src);
}

function processClassification(el, src) {
    const label = getOrCreateLabel(el);
    label.className = 'iris-ai-label iris-ai-label-loading';
    label.textContent = 'IRIS: SCANNING...';

    if (!chrome.runtime || !chrome.runtime.sendMessage) {
        console.warn("IRIS: Extension context invalidated, skipping scan.");
        return;
    }

    try {
        chrome.runtime.sendMessage({ action: 'classify_url', url: src }, (response) => {
            if (chrome.runtime.lastError) {
                // Fails silently if the port closes early
            }
            processedSrcs.add(src);
            label.classList.remove('iris-ai-label-loading');
            
            if (response && response.result) {
                const isAI = response.result === 'ai';
                const isUncertain = response.result === 'uncertain';
                
                if (isUncertain) {
                    label.classList.add('iris-ai-label-uncertain');
                    label.textContent = 'UNCERTAIN';
                } else {
                    label.classList.add(isAI ? 'iris-ai-label-ai' : 'iris-ai-label-real');
                    label.textContent = isAI ? 'AI GENERATED' : 'REAL IMAGE';
                }
            } else {
                label.style.display = 'none';
            }
        });
    } catch (e) {
        console.warn("IRIS: Could not send message to background script.", e);
    }
}

function getOrCreateLabel(el) {
    // Look for a suitable container to attach the label
    let container = el.parentElement;
    // Instagram specific: reel containers are usually a few levels up
    for (let i = 0; i < 3; i++) {
        if (container && container.offsetHeight > 100) break;
        if (container.parentElement) container = container.parentElement;
    }

    let label = elementLabels.get(el);
    if (!label) {
        label = document.createElement('div');
        label.className = 'iris-ai-label';
        // Ensure container can hold absolute label
        if (getComputedStyle(container).position === 'static') {
            container.style.position = 'relative';
        }
        container.appendChild(label);
        elementLabels.set(el, label);
    }
    label.style.display = 'block';
    return label;
}

// 2. Mutation Observer: Watches for new elements or SRC changes
const domObserver = new MutationObserver((mutations) => {
    mutations.forEach(m => {
        if (m.type === 'childList') {
            m.addedNodes.forEach(node => {
                if (node.nodeName === 'IMG' || node.nodeName === 'VIDEO') {
                    scrollObserver.observe(node);
                } else if (node.querySelectorAll) {
                    node.querySelectorAll('img, video').forEach(el => scrollObserver.observe(el));
                }
            });
        } else if (m.type === 'attributes') {
            // Source changed on existing element
            processedSrcs.delete(m.oldValue); // Allow re-scanning the new source
            scanElement(m.target);
        }
    });
});

domObserver.observe(document.body, { 
    childList: true, 
    subtree: true, 
    attributes: true, 
    attributeFilter: ['src', 'poster'],
    attributeOldValue: true
});

// Start watching existing ones
document.querySelectorAll('img, video').forEach(el => scrollObserver.observe(el));
