// Runs before first paint to avoid a theme flash; external so the CSP can forbid inline scripts.
(() => {
    const themeColors = {
        'fwtech-light': '#f8fafc',
        'fwtech-dark': '#0b1320',
        'modern-lite': '#f4f1ea',
    };
    const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    let theme = prefersDark ? 'fwtech-dark' : 'fwtech-light';
    try {
        const savedTheme = localStorage.getItem('fwtech-theme');
        if (savedTheme && savedTheme in themeColors) theme = savedTheme;
    } catch {
        // Fall back to system preference when browser storage is unavailable.
    }
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = themeColors[theme];
    if (theme === 'fwtech-dark') {
        document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content = 'black';
    }
})();
