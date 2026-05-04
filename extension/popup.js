// popup.js
// Update status from background script if needed
chrome.runtime.onMessage.addListener((request) => {
    if (request.action === 'statusUpdate') {
        document.getElementById('status').textContent = 'Status: ' + request.msg;
    }
});
