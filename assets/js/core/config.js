const Config = {
  get(key, fallback = null) {
    try {
      const val = localStorage.getItem(`eve-nexus-${key}`);
      return val !== null ? JSON.parse(val) : fallback;
    } catch { return fallback; }
  },
  set(key, value) {
    localStorage.setItem(`eve-nexus-${key}`, JSON.stringify(value));
  },
  init() {
    const saved = this.get('theme');
    if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.body.classList.add('dark-mode');
    }
  }
};
Config.init();