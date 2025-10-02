// State tracking
let lastWindowId = null;
let lastTabId = null;
let lastReloadTime = 0;
let isReloading = false;
let lastActiveTime = Date.now();
let lastFocusState = true;

// Configuration
const CONFIG = {
    RELOAD_DELAY: 500,
    FOCUS_CHECK_INTERVAL: 200,  // How often to check for program changes
    PROGRAM_SWITCH_THRESHOLD: 300  // Minimum time (ms) to consider it a program switch
};

// Check if URL is localhost
function isLocalhost(url) {
    return url && (
        url.includes('localhost') ||
        url.includes('127.0.0.1')
    );
}

// Helper function to get settings
async function getSettings() {
    return new Promise((resolve) => {
        chrome.storage.sync.get(['reloadOnTabChange', 'reloadOnWindowChange'], (result) => {
            resolve({
                reloadOnTabChange: result.reloadOnTabChange !== false,
                reloadOnWindowChange: result.reloadOnWindowChange !== false
            });
        });
    });
}

// Handle reload with debouncing
async function handleReload(tabId, reason = 'unknown') {
    if (isReloading) return;
    
    const currentTime = Date.now();
    if (currentTime - lastReloadTime < CONFIG.RELOAD_DELAY) return;
    
    try {
        isReloading = true;
        lastReloadTime = currentTime;
        
        await chrome.tabs.reload(tabId);
        console.log(`Tab reloaded (${reason}):`, tabId);
    } catch (error) {
        console.error('Reload error:', error);
    } finally {
        setTimeout(() => {
            isReloading = false;
        }, CONFIG.RELOAD_DELAY);
    }
}

// Check active tab and potentially reload
async function checkAndReloadActiveTab(reason = 'unknown') {
    try {
        const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (activeTab && isLocalhost(activeTab.url)) {
            await handleReload(activeTab.id, reason);
        }
    } catch (error) {
        console.error('Check active tab error:', error);
    }
}

// Program change detection using chrome.windows API
async function handleProgramChange() {
    const settings = await getSettings();
    if (!settings.reloadOnWindowChange) return;

    const currentTime = Date.now();
    const timeSinceLastActive = currentTime - lastActiveTime;

    // If enough time has passed, consider it a program switch
    if (timeSinceLastActive > CONFIG.PROGRAM_SWITCH_THRESHOLD) {
        await checkAndReloadActiveTab('program-switch');
    }
    
    lastActiveTime = currentTime;
}

// Window focus change handler
chrome.windows.onFocusChanged.addListener(async (windowId) => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) {
        // Chrome lost focus - program switch occurred
        lastFocusState = false;
        lastActiveTime = Date.now();
        return;
    }

    const previousFocusState = lastFocusState;
    lastFocusState = true;

    // If Chrome is gaining focus back (program switch)
    if (!previousFocusState) {
        await handleProgramChange();
    }

    // Handle regular window change within Chrome
    if (windowId !== lastWindowId) {
        lastWindowId = windowId;
        const settings = await getSettings();
        if (settings.reloadOnWindowChange) {
            const tabs = await chrome.tabs.query({ active: true, windowId });
            if (tabs[0] && isLocalhost(tabs[0].url)) {
                await handleReload(tabs[0].id, 'window-change');
            }
        }
    }
});

// Tab activation handler
chrome.tabs.onActivated.addListener(async (activeInfo) => {
    if (activeInfo.tabId === lastTabId) return;
    
    const settings = await getSettings();
    if (!settings.reloadOnTabChange) return;
    
    lastTabId = activeInfo.tabId;
    
    try {
        const tab = await chrome.tabs.get(activeInfo.tabId);
        if (isLocalhost(tab.url)) {
            await handleReload(tab.id, 'tab-change');
        }
    } catch (error) {
        console.error('Tab activation error:', error);
    }
});

// Tab update handler for URL changes
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (!changeInfo.url || !tab.active) return;
    
    const settings = await getSettings();
    if (!settings.reloadOnTabChange) return;
    
    if (isLocalhost(changeInfo.url)) {
        await handleReload(tabId, 'url-change');
    }
});

// Set up periodic check for Chrome focus state
let lastKnownState = true;
setInterval(async () => {
    try {
        // Check if any Chrome window has focus
        const windows = await chrome.windows.getAll();
        const hasChromeWindowFocus = windows.some(w => w.focused);
        
        // Detect changes in focus state
        if (hasChromeWindowFocus !== lastKnownState) {
            lastKnownState = hasChromeWindowFocus;
            if (hasChromeWindowFocus) {
                // Chrome gained focus back from another program
                await handleProgramChange();
            }
        }
    } catch (error) {
        console.error('Focus check error:', error);
    }
}, CONFIG.FOCUS_CHECK_INTERVAL);

console.log('Auto Reloader initialized with program change detection');

async function reloadAllLocalhostTabs(reason = 'background-reload') {
    try {
        const windows = await chrome.windows.getAll();
        for (const window of windows) {
            const tabs = await chrome.tabs.query({ windowId: window.id });
            for (const tab of tabs) {
                if (isLocalhost(tab.url)) {
                    await handleReload(tab.id, reason);
                }
            }
        }
    } catch (error) {
        console.error('Reload all localhost tabs error:', error);
    }
}
