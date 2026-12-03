import { inlineStaticFiles } from './stackTemplates';

/**
 * ASTRAFORGE — UNIVERSAL WORKSPACE PREVIEW
 * -----------------------------------------------------------------------------
 * The right-hand « Aperçu » tab must render *any* workspace, not just compiled
 * React apps:
 *
 *   - a static `index.html` is rendered directly, with `style.css` and `script.js`
 *     injected from the workspace artifacts when they exist;
 *   - a compiled React/Vite bundle keeps using the pre-built preview document;
 *   - a Markdown/text deliverable is rendered as a readable document.
 */

export type PreviewMode = 'static-html' | 'react-bundle' | 'document' | 'none';

export interface PreviewFile {
  path: string;
  content: string;
}

export interface WorkspacePreview {
  mode: PreviewMode;
  html: string | null;
  /** Short French label describing what is rendered (shown in the panel header). */
  label: string;
  sourcePath: string | null;
}

const normalizePath = (path: string): string => path.replace(/^\.?\//, '').trim();

const pickEntryHtml = (files: PreviewFile[]): PreviewFile | null => {
  const htmlFiles = files.filter((f) => /\.html?$/i.test(normalizePath(f.path)));
  if (htmlFiles.length === 0) return null;
  const rootIndex = htmlFiles.find((f) => normalizePath(f.path).toLowerCase() === 'index.html');
  if (rootIndex) return rootIndex;
  return [...htmlFiles].sort(
    (a, b) => normalizePath(a.path).split('/').length - normalizePath(b.path).split('/').length
  )[0];
};

const pickAsset = (files: PreviewFile[], preferred: string, extension: RegExp): PreviewFile | null => {
  const candidates = files.filter((f) => extension.test(normalizePath(f.path)));
  if (candidates.length === 0) return null;
  const preferredMatch = candidates.find(
    (f) => normalizePath(f.path).toLowerCase() === preferred
  );
  return preferredMatch || candidates[0];
};

export const hasReactArtifacts = (files: PreviewFile[]): boolean =>
  files.some((f) => /\.(tsx|jsx)$/i.test(normalizePath(f.path))) ||
  files.some((f) => normalizePath(f.path) === 'package.json');

export const hasStaticHtmlEntry = (files: PreviewFile[]): boolean =>
  pickEntryHtml(files) !== null && !hasReactArtifacts(files);

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Minimal, dependency-free Markdown → HTML renderer for document deliverables. */
export function renderMarkdownPreview(markdown: string, title = 'Document'): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;
  let inCode = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  const inline = (text: string) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\s)\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" rel="noreferrer noopener">$1</a>');

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (/^```/.test(line)) {
      closeList();
      out.push(inCode ? '</code></pre>' : '<pre><code>');
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(escapeHtml(raw));
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      closeList();
      const depth = line.match(/^#+/)?.[0].length || 1;
      out.push(`<h${depth}>${inline(line.replace(/^#+\s*/, ''))}</h${depth}>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      closeList();
      out.push(`<p class="md-list">${inline(line)}</p>`);
      continue;
    }
    if (line.trim() === '') {
      closeList();
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  if (inCode) out.push('</code></pre>');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 32px clamp(18px, 5vw, 56px); background: #141413; color: #ececea;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.65; }
  h1, h2, h3, h4, h5, h6 { color: #f8f8f7; margin: 1.4em 0 0.5em; line-height: 1.25; }
  h1 { font-size: 1.7rem; border-bottom: 1px solid #2e2e2d; padding-bottom: 10px; }
  h2 { font-size: 1.3rem; }
  h3 { font-size: 1.1rem; }
  p, li { font-size: 0.95rem; color: #d4d4d0; }
  blockquote { margin: 12px 0; padding: 10px 16px; border-left: 3px solid #34d399;
    background: #1b1b1a; color: #a1a19d; }
  code { background: #222221; border: 1px solid #2e2e2d; border-radius: 5px; padding: 1px 5px;
    font-size: 0.85em; color: #8ee6bf; }
  pre { background: #0f0f0e; border: 1px solid #2e2e2d; border-radius: 10px; padding: 14px;
    overflow: auto; }
  pre code { border: 0; background: none; padding: 0; color: #deded9; }
  a { color: #6ee7b7; }
  ul { padding-left: 20px; }
  hr { border: 0; border-top: 1px solid #2e2e2d; margin: 26px 0; }
  .md-list { margin: 4px 0; }
</style>
</head>
<body>
${out.join('\n')}
</body>
</html>`;
}

/**
 * Build the universal preview for the artifacts panel.
 * `fallbackHtml` is the pre-rendered document produced by the agent (React build).
 */
export function buildWorkspacePreview(
  files: PreviewFile[],
  fallbackHtml?: string | null
): WorkspacePreview {
  const entryHtml = pickEntryHtml(files);
  const reactArtifacts = hasReactArtifacts(files);

  if (entryHtml && !reactArtifacts) {
    const css = pickAsset(files, 'style.css', /\.css$/i);
    const js = pickAsset(files, 'script.js', /\.(js|mjs)$/i);
    const html = inlineStaticFiles(entryHtml.content, css?.content || '', js?.content || '');
    const injected = [css?.path, js?.path].filter(Boolean) as string[];

    return {
      mode: 'static-html',
      html,
      label:
        injected.length > 0
          ? `${normalizePath(entryHtml.path)} • ${injected.join(' + ')} injecté(s)`
          : `${normalizePath(entryHtml.path)} • rendu direct`,
      sourcePath: normalizePath(entryHtml.path),
    };
  }

  if (fallbackHtml && fallbackHtml.trim()) {
    return {
      mode: reactArtifacts ? 'react-bundle' : 'static-html',
      html: fallbackHtml,
      label: reactArtifacts
        ? 'Application React compilée (bundle Vite)'
        : 'Document HTML généré',
      sourcePath: entryHtml ? normalizePath(entryHtml.path) : null,
    };
  }

  // React sources without a compiled bundle: render a readable fallback note.
  if (reactArtifacts) {
    return {
      mode: 'none',
      html: null,
      label: 'Build React requis pour l’aperçu interactif',
      sourcePath: entryHtml ? normalizePath(entryHtml.path) : null,
    };
  }

  const markdown = files.find((f) => /\.(md|mdx|txt)$/i.test(normalizePath(f.path)));
  if (markdown) {
    return {
      mode: 'document',
      html: renderMarkdownPreview(
        markdown.content,
        normalizePath(markdown.path).split('/').pop() || 'Document'
      ),
      label: `${normalizePath(markdown.path)} • document`,
      sourcePath: normalizePath(markdown.path),
    };
  }

  return { mode: 'none', html: null, label: 'Aucun aperçu disponible', sourcePath: null };
}
