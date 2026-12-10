import { ref } from 'vue';

export type ThemeName = 'fwtech-light' | 'fwtech-dark' | 'modern-lite';

export interface ThemeOption {
    name: ThemeName;
    label: string;
    colors: [string, string, string];
}

const STORAGE_KEY = 'fwtech-theme';
const THEME_COLORS: Record<ThemeName, string> = {
    'fwtech-light': '#f8fafc',
    'fwtech-dark': '#0b1320',
    'modern-lite': '#f4f1ea',
};

export const themeOptions: ThemeOption[] = [
    { name: 'fwtech-light', label: 'Light', colors: ['#f8fafc', '#0083a8', '#0f243e'] },
    { name: 'fwtech-dark', label: 'Dark', colors: ['#0b1320', '#00c4f0', '#1e293b'] },
    { name: 'modern-lite', label: 'Warm Lite', colors: ['#f4f1ea', '#e07a5f', '#81b29a'] },
];

function isThemeName(value: string | undefined): value is ThemeName {
    return themeOptions.some((option) => option.name === value);
}

function readInitialTheme(): ThemeName {
    if (typeof document === 'undefined') return 'fwtech-light';
    const currentTheme = document.documentElement.dataset.theme;
    return isThemeName(currentTheme) ? currentTheme : 'fwtech-light';
}

const theme = ref<ThemeName>(readInitialTheme());

function applyTheme(nextTheme: ThemeName) {
    theme.value = nextTheme;
    document.documentElement.dataset.theme = nextTheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[nextTheme]);
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute(
        'content',
        nextTheme === 'fwtech-dark' ? 'black' : 'default',
    );

    try {
        localStorage.setItem(STORAGE_KEY, nextTheme);
    } catch {
        // The active theme still applies when browser storage is unavailable.
    }
}

export function useTheme() {
    return { theme, themeOptions, applyTheme };
}