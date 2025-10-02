document.addEventListener('DOMContentLoaded', async () => {
  const tabChangeSwitch = document.getElementById('tabChangeSwitch');
  const windowChangeSwitch = document.getElementById('windowChangeSwitch');

  // Check for the availability of chrome.storage APIs
  if (chrome.storage && chrome.storage.sync) {
    // Load the current settings from storage
    chrome.storage.sync.get(['reloadOnTabChange', 'reloadOnWindowChange'], (data) => {
      tabChangeSwitch.checked = data.reloadOnTabChange !== false;
      windowChangeSwitch.checked = data.reloadOnWindowChange !== false; 
    });

    // Update settings when checkboxes are toggled
    tabChangeSwitch.addEventListener('change', () => {
      chrome.storage.sync.set({ reloadOnTabChange: tabChangeSwitch.checked });
    });

    windowChangeSwitch.addEventListener('change', () => {
      chrome.storage.sync.set({ reloadOnWindowChange: windowChangeSwitch.checked });
    });
  }
});

// Dark mode functionality
document.addEventListener('DOMContentLoaded', () => {
  const darkToggleIcon = document.querySelector('.dark-toogle');
  const body = document.body;

  // Check for system preference and stored preference
  function checkInitialMode() {
    // Check if user has previously selected a mode
    const savedMode = localStorage.getItem('autoLocalTheme');
    
    // Check system preference
    const prefersDarkMode = window.matchMedia('(prefers-color-scheme: dark)');

    if (savedMode === 'dark' || (savedMode === null && prefersDarkMode.matches)) {
      enableDarkMode();
    } else {
      enableLightMode();
    }
  }

  function enableDarkMode() {
    body.classList.add('dark-mode');
    localStorage.setItem('autoLocalTheme', 'dark');
    document.documentElement.style.setProperty('--bg-color', '#222326');
    document.documentElement.style.setProperty('--text-color', '#ffffff');
    document.documentElement.style.setProperty('--switch-bg', '#444');
    document.documentElement.style.setProperty('--switch-active-bg', '#027a6c');
  }

  function enableLightMode() {
    body.classList.remove('dark-mode');
    localStorage.setItem('autoLocalTheme', 'light');
    document.documentElement.style.setProperty('--bg-color', '#ffffff');
    document.documentElement.style.setProperty('--text-color', '#000000');
    document.documentElement.style.setProperty('--switch-bg', 'grey');
    document.documentElement.style.setProperty('--switch-active-bg', '#027a6c');
  }

  // Toggle dark mode
  darkToggleIcon.addEventListener('click', () => {
    if (body.classList.contains('dark-mode')) {
      enableLightMode();
    } else {
      enableDarkMode();
    }
  });

  // Initialize mode on load
  checkInitialMode();

  // Listen for system dark mode changes
  const prefersDarkMode = window.matchMedia('(prefers-color-scheme: dark)');
  prefersDarkMode.addListener((e) => {
    if (localStorage.getItem('autoLocalTheme') === null) {
      if (e.matches) {
        enableDarkMode();
      } else {
        enableLightMode();
      }
    }
  });
});

// Constants for time tracking
const MINUTE_IN_MS = 60000;
const STORAGE_KEYS = {
  TODAY: 'todayTime',
  YESTERDAY: 'yesterdayTime',
  TOTAL: 'totalTime',
  LAST_DATE: 'lastDate',
  START_TIME: 'startTime',
  IS_TRACKING: 'isTracking'
};

class TimeTracker {
  constructor() {
    this.state = {
      todayTime: 0,
      yesterdayTime: 0,
      totalTime: 0,
      startTime: null,
      isTracking: false
    };
    
    this.initializeTracker();
  }

  async initializeTracker() {
    await this.loadSavedTimes();
    this.setupTracking();
    this.setupDisplay();
  }

  async loadSavedTimes() {
    if (chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(Object.values(STORAGE_KEYS));
      const currentDate = new Date().toDateString();

      // Handle day change
      if (result.lastDate !== currentDate) {
        this.state.yesterdayTime = result.todayTime || 0;
        this.state.todayTime = 0;
      } else {
        this.state.todayTime = result.todayTime || 0;
        this.state.yesterdayTime = result.yesterdayTime || 0;
      }

      this.state.totalTime = result.totalTime || 0;
      this.state.startTime = result.startTime;
      this.state.isTracking = result.isTracking || false;

      // Handle browser restart while tracking
      if (this.state.isTracking && this.state.startTime) {
        const offlineTime = Date.now() - this.state.startTime;
        if (offlineTime > 0 && offlineTime < 24 * 60 * MINUTE_IN_MS) {
          this.updateTimes(offlineTime);
        }
      }

      await this.saveState();
      this.updateDisplay();
    }
  }

  setupTracking() {
    this.checkCurrentTab();
    setInterval(() => {
      if (this.state.isTracking) {
        const elapsed = Date.now() - this.state.startTime;
        this.updateTimes(elapsed);
        this.state.startTime = Date.now();
        this.saveState();
        this.updateDisplay();
      }
    }, MINUTE_IN_MS);
  }

  setupDisplay() {
    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes) => {
        if (changes[STORAGE_KEYS.TODAY] || 
            changes[STORAGE_KEYS.YESTERDAY] || 
            changes[STORAGE_KEYS.TOTAL]) {
          this.updateDisplay();
        }
      });
    }
  }

  async checkCurrentTab() {
    try {
      if (chrome.tabs) {
        const tabs = await chrome.tabs.query({active: true, currentWindow: true});
        if (tabs[0] && this.isLocalhost(tabs[0].url)) {
          this.startTracking();
        } else {
          this.stopTracking();
        }
      }
    } catch (error) {
      console.error("Error checking current tab:", error);
    }
  }

  startTracking() {
    if (!this.state.isTracking) {
      this.state.isTracking = true;
      this.state.startTime = Date.now();
      this.saveState();
    }
  }

  async stopTracking() {
    if (this.state.isTracking) {
      const elapsed = Date.now() - this.state.startTime;
      this.updateTimes(elapsed);
      this.state.isTracking = false;
      this.state.startTime = null;
      await this.saveState();
      this.updateDisplay();
    }
  }

  updateTimes(elapsed) {
    this.state.todayTime += elapsed;
    this.state.totalTime += elapsed;
  }

  async saveState() {
    if (chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.TODAY]: this.state.todayTime,
        [STORAGE_KEYS.YESTERDAY]: this.state.yesterdayTime,
        [STORAGE_KEYS.TOTAL]: this.state.totalTime,
        [STORAGE_KEYS.LAST_DATE]: new Date().toDateString(),
        [STORAGE_KEYS.START_TIME]: this.state.startTime,
        [STORAGE_KEYS.IS_TRACKING]: this.state.isTracking
      });
    }
  }

  formatTime(milliseconds) {
    const hours = Math.floor(milliseconds / (1000 * 60 * 60));
    const minutes = Math.floor((milliseconds % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours} Hrs ${minutes} Min`;
  }

  // updateDisplay() {
  //   document.getElementById('hours-today').textContent = 
  //     this.formatTime(this.state.todayTime);
  //   document.getElementById('yesterday').textContent = 
  //     this.formatTime(this.state.yesterdayTime);
  //   document.getElementById('lifetime').textContent = 
  //     this.formatTime(this.state.totalTime);
  // }

  isLocalhost(url) {
    if (!url) return false;
    return /^(http:\/\/|https:\/\/)?([a-zA-Z0-9-]+\.)*localhost(:\d+)?\/?/.test(url) ||
           /^(http:\/\/|https:\/\/)?(127\.0\.0\.1)(:\d+)?\/?/.test(url);
  }
}

// Initialize tracker when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  const tracker = new TimeTracker();

  if (chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener(async (activeInfo) => {
      try {
        const tab = await chrome.tabs.get(activeInfo.tabId);
        if (tracker.isLocalhost(tab.url)) {
          tracker.startTracking();
        } else {
          tracker.stopTracking();
        }
      } catch (error) {
        console.error("Error handling tab change:", error);
      }
    });
  }

  if (chrome.windows && chrome.windows.onFocusChanged) {
    chrome.windows.onFocusChanged.addListener((windowId) => {
      if (windowId === chrome.windows.WINDOW_ID_NONE) {
        tracker.stopTracking();
      } else {
        tracker.checkCurrentTab();
      }
    });
  }
});
