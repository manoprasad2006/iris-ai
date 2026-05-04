# IRIS-AI Extension Setup

This extension uses your trained CLIP-based model to label images on web pages as **AI** or **REAL**.

## Important: Model Size Warning
Your current model (`ai_detector.onnx`) is **1.2GB**. 
Chrome extensions have a memory limit for service workers. Loading a 1.2GB model into RAM might cause the extension to crash or be extremely slow.

**Recommendation:** 
1. Re-export using a smaller CLIP model (e.g., `ViT-B-32`).
2. Or use ONNX quantization to reduce the file size.

## Setup Instructions

1.  **Copy the Model:**
    Copy `ai_detector.onnx` from the root directory into the `extension/` folder.

2.  **Get ONNX Runtime (Automated):**
    I've already run these steps for you:
    - `npm install onnxruntime-web`
    - Copied necessary files (`.js` and `.wasm`) to `extension/lib/`.
    
    If you ever need to update them, you can use:
    ```powershell
    copy-item "node_modules\onnxruntime-web\dist\ort.min.js" "extension\lib\"
    copy-item "node_modules\onnxruntime-web\dist\*.wasm" "extension\lib\"
    ```

3.  **Install in Chrome:**
    - Open Chrome and go to `chrome://extensions/`
    - Enable **Developer mode** (top right).
    - Click **Load unpacked**.
    - Select the `extension` folder.

## How it works
- `content.js`: Scans the page for images, resizes them to 224x224, and normalizes them using CLIP's mean/std.
- `background.js`: Loads the ONNX model into a WebAssembly (WASM) session and runs inference.
- `styles.css`: Adds a sleek, premium-looking glassmorphism badge to the images.
