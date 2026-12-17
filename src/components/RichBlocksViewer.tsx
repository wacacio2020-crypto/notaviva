import DOMPurify from 'dompurify';
import React, { useEffect, useId, useMemo, useState } from 'react';

interface MermaidBlockProps {
  code: string;
}

export const MermaidDiagram: React.FC<MermaidBlockProps> = ({ code }) => {
  const rawId = useId();
  const safeId = `nv-mmd-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDarkTheme(root.classList.contains('dark'));
    });
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function renderDiagram() {
      const trimmed = code.trim();
      if (!trimmed) {
        setSvg(null);
        setError(null);
        return;
      }
      try {
        const mermaidMod = await import('mermaid');
        const mermaid = mermaidMod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: isDarkTheme ? 'dark' : 'default',
          securityLevel: 'strict',
        });
        const rendered = await mermaid.render(`${safeId}-${Date.now()}`, trimmed);
        const safeSvg = DOMPurify.sanitize(rendered.svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
        });
        if (!cancelled) {
          setSvg(safeSvg);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvg(null);
          setError(err instanceof Error ? err.message : 'Sintaxe Mermaid inválida');
        }
      }
    }
    renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, safeId, isDarkTheme]);

  if (error) {
    return (
      <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
        Erro no diagrama Mermaid: {error}
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
        Renderizando diagrama...
      </div>
    );
  }

  return (
    <div
      className="nv-mermaid-render overflow-x-auto p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex justify-center"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
};

interface MathFormulaProps {
  tex: string;
}

export const MathFormula: React.FC<MathFormulaProps> = ({ tex }) => {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function renderMath() {
      const trimmed = tex.trim();
      if (!trimmed) {
        setHtml(null);
        setError(null);
        return;
      }
      try {
        await import('katex/dist/katex.min.css');
        const katexMod = await import('katex');
        const katex = katexMod.default;
        const out = katex.renderToString(trimmed, {
          displayMode: true,
          throwOnError: false,
          strict: false,
        });
        if (!cancelled) {
          setHtml(out);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Fórmula LaTeX inválida');
        }
      }
    }
    renderMath();
    return () => {
      cancelled = true;
    };
  }, [tex]);

  if (error) {
    return (
      <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs text-amber-700 dark:text-amber-300">
        Erro LaTeX: {error}
      </div>
    );
  }

  if (!html) {
    return (
      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-400 font-mono">
        {tex}
      </div>
    );
  }

  return (
    <div
      className="overflow-x-auto py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-900 dark:text-slate-100"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export interface ExtractedRichBlocks {
  diagrams: string[];
  formulas: string[];
}

export function extractRichBlocksFromHtml(contentHtml: string): ExtractedRichBlocks {
  if (
    !contentHtml ||
    (!contentHtml.includes('nv-mermaid') &&
      !contentHtml.includes('data-lang="mermaid"') &&
      !contentHtml.includes('nv-math') &&
      !contentHtml.includes('$$'))
  ) {
    return { diagrams: [], formulas: [] };
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(contentHtml, 'text/html');

  const diagrams: string[] = [];
  doc.querySelectorAll('pre.nv-mermaid, pre[data-lang="mermaid"]').forEach((el) => {
    const code = (el.textContent || '').trim();
    if (code) diagrams.push(code);
  });

  const formulas: string[] = [];
  doc.querySelectorAll('.nv-math').forEach((el) => {
    const attrTex = el.getAttribute('data-tex');
    const raw = (attrTex || el.textContent || '').replace(/^\$\$|\$\$$/g, '').trim();
    if (raw) formulas.push(raw);
  });

  // Also detect $$...$$ math blocks in text paragraphs
  const textBody = doc.body.textContent || '';
  const dollarMatches = textBody.matchAll(/\$\$([^$]{2,400})\$\$/g);
  for (const m of dollarMatches) {
    const tex = m[1]?.trim();
    if (tex && !formulas.includes(tex)) {
      formulas.push(tex);
    }
  }

  return { diagrams, formulas };
}

interface NoteRichPreviewsProps {
  contentHtml: string;
}

export const NoteRichPreviews: React.FC<NoteRichPreviewsProps> = ({ contentHtml }) => {
  const { diagrams, formulas } = useMemo(
    () => extractRichBlocksFromHtml(contentHtml),
    [contentHtml]
  );

  if (diagrams.length === 0 && formulas.length === 0) return null;

  return (
    <section className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        Visualização renderizada ({diagrams.length + formulas.length})
      </div>
      {diagrams.map((code, idx) => (
        <div key={`mmd-${idx}`} className="space-y-1">
          <div className="text-[11px] font-mono text-slate-400">Diagrama {idx + 1}</div>
          <MermaidDiagram code={code} />
        </div>
      ))}
      {formulas.map((tex, idx) => (
        <div key={`math-${idx}`} className="space-y-1">
          <div className="text-[11px] font-mono text-slate-400">Fórmula {idx + 1}</div>
          <MathFormula tex={tex} />
        </div>
      ))}
    </section>
  );
};
