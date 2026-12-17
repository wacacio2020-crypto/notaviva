import { Check, Moon, Palette, RotateCcw, Search, Sparkles, Sun, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import {
  CURATED_THEMES,
  THEME_CATEGORY_LABELS,
  type AppThemeDefinition,
  type ThemeCategory,
} from '../utils/themes';

interface ThemePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeColorThemeId: string | null;
  onSelectTheme: (theme: AppThemeDefinition) => void;
  onResetDefaultTheme: () => void;
}

type BrightnessFilter = 'all' | 'light' | 'dark';

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  isOpen,
  onClose,
  activeColorThemeId,
  onSelectTheme,
  onResetDefaultTheme,
}) => {
  const [search, setSearch] = useState('');
  const [brightness, setBrightness] = useState<BrightnessFilter>('all');
  const [category, setCategory] = useState<ThemeCategory | 'all'>('all');

  useEscapeKey(isOpen, onClose);

  const filteredThemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CURATED_THEMES.filter((theme) => {
      if (brightness === 'light' && theme.isDark) return false;
      if (brightness === 'dark' && !theme.isDark) return false;
      if (category !== 'all' && theme.category !== category) return false;
      if (!q) return true;
      return (
        theme.name.toLowerCase().includes(q) ||
        theme.subtitle.toLowerCase().includes(q) ||
        theme.category.toLowerCase().includes(q)
      );
    });
  }, [search, brightness, category]);

  const activeTheme = useMemo(
    () => CURATED_THEMES.find((t) => t.id === activeColorThemeId) || null,
    [activeColorThemeId]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Galeria de 50 temas harmoniosos"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/12 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>50 Temas Harmoniosos</span>
                {activeTheme && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 truncate max-w-[190px]">
                    Atual: {activeTheme.name}
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Paletas equilibradas para leitura longa · clique em qualquer tema para aplicar na hora
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeColorThemeId && (
              <button
                type="button"
                onClick={onResetDefaultTheme}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Tema Padrão</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar galeria de temas"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tema (ex: sálvia, nord, café, ametista, azul)..."
                className="w-full pl-9 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpar busca de tema"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBrightness('all')}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  brightness === 'all'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Todos ({CURATED_THEMES.length})
              </button>
              <button
                type="button"
                onClick={() => setBrightness('light')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  brightness === 'light'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>Claros (25)</span>
              </button>
              <button
                type="button"
                onClick={() => setBrightness('dark')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  brightness === 'dark'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Moon className="w-3 h-3" />
                <span>Escuros (25)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`px-2.5 py-1 rounded-md border font-medium whitespace-nowrap transition-colors ${
                category === 'all'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              Todas as famílias
            </button>
            {THEME_CATEGORY_LABELS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-2.5 py-1 rounded-md border font-medium whitespace-nowrap transition-colors ${
                  category === cat.id
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Themes Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredThemes.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <Sparkles className="w-7 h-7 mx-auto opacity-50" />
              <p>Nenhum tema encontrado para &ldquo;{search}&rdquo;.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredThemes.map((theme) => {
                const isActive = activeColorThemeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onSelectTheme(theme)}
                    className={`group text-left rounded-xl border p-3 transition-all hover:shadow-md ${
                      isActive
                        ? 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/25'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {/* Miniature 3-Pane Harmonious UI Preview */}
                    <div
                      className="h-20 rounded-lg border overflow-hidden flex mb-2.5 relative"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                      }}
                    >
                      {/* Mini Sidebar */}
                      <div
                        className="w-1/3 h-full p-2 flex flex-col justify-between border-r"
                        style={{
                          backgroundColor: theme.bgSidebar,
                          borderColor: theme.border,
                        }}
                      >
                        <div className="space-y-1.5">
                          <div
                            className="h-2.5 w-full rounded-sm"
                            style={{ backgroundColor: theme.accent }}
                          />
                          <div
                            className="h-1.5 w-4/5 rounded-sm opacity-65"
                            style={{ backgroundColor: theme.border }}
                          />
                          <div
                            className="h-1.5 w-3/5 rounded-sm opacity-50"
                            style={{ backgroundColor: theme.border }}
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: theme.bgSidebar }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: theme.bgCanvas }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: theme.accent }}
                          />
                        </div>
                      </div>

                      {/* Mini Editor Canvas */}
                      <div className="flex-1 p-2.5 flex flex-col justify-between">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className="h-2.5 w-3/5 rounded-sm"
                              style={{
                                backgroundColor: theme.isDark
                                  ? 'rgba(241, 245, 249, 0.85)'
                                  : 'rgba(15, 23, 42, 0.82)',
                              }}
                            />
                            <span
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                              style={{
                                backgroundColor: theme.accentSoft,
                                color: theme.accentText,
                              }}
                            >
                              Tag
                            </span>
                          </div>
                          <div
                            className="h-1.5 w-full rounded-sm opacity-35"
                            style={{
                              backgroundColor: theme.isDark ? '#cbd5e1' : '#334155',
                            }}
                          />
                          <div
                            className="h-1.5 w-4/5 rounded-sm opacity-25"
                            style={{
                              backgroundColor: theme.isDark ? '#cbd5e1' : '#334155',
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between">
                          <span
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded text-white"
                            style={{ backgroundColor: theme.accent }}
                          >
                            NotaViva
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white shadow-xs">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Title & Subtitle */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {theme.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {theme.subtitle}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                          theme.isDark
                            ? 'bg-slate-800 text-slate-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {theme.isDark ? 'Escuro' : 'Claro'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <span className="text-slate-500 dark:text-slate-400">
            Exibindo <strong className="text-slate-700 dark:text-slate-200">{filteredThemes.length}</strong> de{' '}
            {CURATED_THEMES.length} temas harmoniosos
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
