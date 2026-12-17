import type { NoteBgColor, NoteCoverColor } from '../types';

export const NOTE_BG_THEMES: Array<{
  id: NoteBgColor | null;
  label: string;
  swatch: string;
  surfaceClass: string;
}> = [
  {
    id: null,
    label: 'Padrão',
    swatch: '#ffffff',
    surfaceClass: 'bg-white dark:bg-slate-950',
  },
  {
    id: 'cream',
    label: 'Creme',
    swatch: '#fef3c7',
    surfaceClass: 'bg-[#fef9ec] dark:bg-[#241f14]',
  },
  {
    id: 'mint',
    label: 'Menta',
    swatch: '#bbf7d0',
    surfaceClass: 'bg-[#effaf3] dark:bg-[#0f2419]',
  },
  {
    id: 'sky',
    label: 'Céu',
    swatch: '#bae6fd',
    surfaceClass: 'bg-[#f0f7ff] dark:bg-[#0f1f30]',
  },
  {
    id: 'lavender',
    label: 'Lavanda',
    swatch: '#ddd6fe',
    surfaceClass: 'bg-[#f6f2ff] dark:bg-[#1e1633]',
  },
  {
    id: 'peach',
    label: 'Pêssego',
    swatch: '#fed7aa',
    surfaceClass: 'bg-[#fff4ed] dark:bg-[#2b1810]',
  },
  {
    id: 'rose',
    label: 'Rosa',
    swatch: '#fecdd3',
    surfaceClass: 'bg-[#fff1f5] dark:bg-[#2a131c]',
  },
];

export const NOTE_COVER_THEMES: Array<{
  id: NoteCoverColor | null;
  label: string;
  swatch: string;
  bannerClass: string;
  barClass: string;
}> = [
  {
    id: null,
    label: 'Sem capa',
    swatch: 'transparent',
    bannerClass: '',
    barClass: '',
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    swatch: '#10b981',
    bannerClass:
      'bg-gradient-to-r from-emerald-500/20 via-teal-500/15 to-emerald-600/10 dark:from-emerald-500/25 dark:via-teal-500/15 dark:to-emerald-950/30',
    barClass: 'bg-emerald-500',
  },
  {
    id: 'sky',
    label: 'Oceano',
    swatch: '#0ea5e9',
    bannerClass:
      'bg-gradient-to-r from-sky-500/20 via-blue-500/15 to-cyan-500/10 dark:from-sky-500/25 dark:via-blue-500/15 dark:to-sky-950/30',
    barClass: 'bg-sky-500',
  },
  {
    id: 'amber',
    label: 'Âmbar',
    swatch: '#f59e0b',
    bannerClass:
      'bg-gradient-to-r from-amber-500/20 via-orange-400/15 to-yellow-500/10 dark:from-amber-500/25 dark:via-orange-500/15 dark:to-amber-950/30',
    barClass: 'bg-amber-500',
  },
  {
    id: 'violet',
    label: 'Violeta',
    swatch: '#8b5cf6',
    bannerClass:
      'bg-gradient-to-r from-violet-500/20 via-indigo-500/15 to-fuchsia-500/10 dark:from-violet-500/25 dark:via-indigo-500/15 dark:to-violet-950/30',
    barClass: 'bg-violet-500',
  },
  {
    id: 'rose',
    label: 'Coral',
    swatch: '#f43f5e',
    bannerClass:
      'bg-gradient-to-r from-rose-500/20 via-pink-500/15 to-orange-400/10 dark:from-rose-500/25 dark:via-pink-500/15 dark:to-rose-950/30',
    barClass: 'bg-rose-500',
  },
  {
    id: 'slate',
    label: 'Grafite',
    swatch: '#64748b',
    bannerClass:
      'bg-gradient-to-r from-slate-400/25 via-slate-500/15 to-slate-300/10 dark:from-slate-600/35 dark:via-slate-700/25 dark:to-slate-900/30',
    barClass: 'bg-slate-500',
  },
];

export const NOTE_ICON_PRESETS = [
  '📝',
  '💡',
  '🚀',
  '📌',
  '✅',
  '📅',
  '📚',
  '💼',
  '🏠',
  '🎯',
  '🔥',
  '💰',
  '❤️',
  '🛠️',
];

export function getNoteBgSurfaceClass(bgColor?: NoteBgColor | null): string {
  const found = NOTE_BG_THEMES.find((t) => t.id === (bgColor ?? null));
  return found ? found.surfaceClass : 'bg-white dark:bg-slate-950';
}

export function getNoteBgSwatch(bgColor?: NoteBgColor | null): string | null {
  if (!bgColor) return null;
  return NOTE_BG_THEMES.find((t) => t.id === bgColor)?.swatch || null;
}

export function getNoteCoverTheme(coverColor?: NoteCoverColor | null) {
  if (!coverColor) return null;
  return NOTE_COVER_THEMES.find((t) => t.id === coverColor) || null;
}
