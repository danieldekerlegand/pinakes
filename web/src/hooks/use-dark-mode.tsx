import { useSyncExternalStore } from 'react';
import { watchTheme } from './use-theme';

const DM_STORAGE_KEY = 'pinakes-dark-mode';

function stored(): string | null {
  try {
    return localStorage.getItem(DM_STORAGE_KEY);
  } catch {
    return null;
  }
}

function apply(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
}

/** Sets the theme for every page: the reader's own choice, else what their system asks for. */
export function startTheme() {
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const refresh = () => {
    const choice = stored();
    apply(choice === null ? system.matches : choice === 'true');
  };
  refresh();
  system.addEventListener('change', refresh);
  window.addEventListener('storage', refresh);
}

function toggleDarkMode() {
  const dark = !isDark();
  apply(dark);
  try {
    localStorage.setItem(DM_STORAGE_KEY, String(dark));
  } catch {
    // Without storage the choice lasts until the page is left
  }
}

const isDark = () => document.documentElement.classList.contains('dark');

export function useDarkMode() {
  const darkMode = useSyncExternalStore(watchTheme, isDark, () => false);
  return { darkMode, toggleDarkMode };
}
