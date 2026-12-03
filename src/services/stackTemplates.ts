import { StackPlan, TargetStack, getStackPlan } from './stackPlanner';

/**
 * ASTRAFORGE — DETERMINISTIC DELIVERABLE BUILDERS
 * -----------------------------------------------------------------------------
 * Offline / fallback generators that respect the chosen stack. They never force
 * React: a static HTML request gets `index.html` + `style.css` + `script.js`, a
 * Python request gets `main.py`, a document request gets Markdown only.
 */

export interface DeliverableInput {
  name: string;
  description: string;
  requirements: string[];
  followUpNote?: string;
  /** Optional stack override when the caller already resolved the plan. */
  plan?: StackPlan;
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const escapeTemplate = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

const escapeDoubleQuoted = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const escapeSingleQuotedPython = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

const slug = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'astraforge-project';

const requirementsOf = (input: DeliverableInput): string[] =>
  input.requirements.length > 0
    ? input.requirements
    : ['Interface responsive', 'Design sombre mat', 'Interactions accessibles'];

/** Inline-safe CSS variable driven stylesheet (used by both HTML pages and previews). */
const buildStylesheet = (title: string): string => `/* ${title} — design system généré par AstraForge */
:root {
  --bg: #101010;
  --surface: #181817;
  --surface-2: #1f1f1e;
  --border: #2e2e2d;
  --text: #f8f8f7;
  --muted: #a1a19d;
  --accent: #34d399;
  --accent-soft: rgba(52, 211, 153, 0.12);
  --radius: 18px;
  --shadow: 0 18px 48px rgba(0, 0, 0, 0.42);
}

* { box-sizing: border-box; }

html { scroll-behavior: smooth; }

body {
  margin: 0;
  min-height: 100vh;
  background:
    radial-gradient(1100px 520px at 12% -10%, rgba(52, 211, 153, 0.12), transparent 60%),
    var(--bg);
  color: var(--text);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.container { width: min(1120px, 92vw); margin-inline: auto; }

header.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  backdrop-filter: blur(14px);
  background: rgba(16, 16, 16, 0.82);
  border-bottom: 1px solid var(--border);
}

.nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.brand-mark {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-soft);
  border: 1px solid rgba(52, 211, 153, 0.35);
  color: var(--accent);
  font-size: 14px;
}

.nav-links { display: flex; align-items: center; gap: 22px; }
.nav-links a { color: var(--muted); text-decoration: none; font-size: 14px; }
.nav-links a:hover { color: var(--text); }

.btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 550;
  cursor: pointer;
  text-decoration: none;
  transition: transform 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}

.btn:hover { background: #292927; transform: translateY(-1px); }

.btn-primary {
  background: var(--text);
  color: #101010;
  border-color: transparent;
}

.btn-primary:hover { background: #ffffff; }

.hero { padding: 84px 0 64px; }

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  font-size: 12px;
  margin-bottom: 22px;
}

.hero h1 {
  margin: 0 0 18px;
  font-size: clamp(2rem, 5vw, 3.4rem);
  line-height: 1.08;
  letter-spacing: -0.03em;
}

.hero p.lead {
  margin: 0 0 28px;
  max-width: 62ch;
  color: var(--muted);
  font-size: 1.05rem;
}

.hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 18px;
  padding: 24px 0 72px;
}

.card {
  background: linear-gradient(180deg, var(--surface-2), var(--surface));
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 22px;
  box-shadow: var(--shadow);
  transition: transform 0.18s ease, border-color 0.18s ease;
}

.card:hover { transform: translateY(-3px); border-color: #3b3b39; }

.card h3 { margin: 12px 0 8px; font-size: 1rem; }
.card p { margin: 0; color: var(--muted); font-size: 0.92rem; }

.card-icon {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: var(--accent-soft);
  border: 1px solid rgba(52, 211, 153, 0.28);
  color: var(--accent);
  font-size: 15px;
}

section.contact { padding: 24px 0 88px; }

.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: calc(var(--radius) + 4px);
  padding: clamp(22px, 4vw, 38px);
  box-shadow: var(--shadow);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
  margin-top: 18px;
}

label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 6px; }

input, textarea {
  width: 100%;
  background: #141413;
  border: 1px solid var(--border);
  border-radius: 12px;
  color: var(--text);
  padding: 11px 13px;
  font-size: 14px;
  font-family: inherit;
  outline: none;
  transition: border-color 0.15s ease;
}

input:focus, textarea:focus { border-color: #4a4a47; }

textarea { min-height: 96px; resize: vertical; }

.form-status {
  margin-top: 14px;
  font-size: 13px;
  min-height: 20px;
  color: var(--accent);
}

.form-status[data-state="error"] { color: #fca5a5; }

footer.site-footer {
  border-top: 1px solid var(--border);
  padding: 26px 0;
  color: #7c7c77;
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
}

.reveal { opacity: 0; transform: translateY(14px); transition: opacity 0.5s ease, transform 0.5s ease; }
.reveal.is-visible { opacity: 1; transform: none; }

@media (max-width: 720px) {
  .nav-links { display: none; }
  .nav-links.is-open {
    display: flex;
    position: absolute;
    inset: 61px 4vw auto;
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
    padding: 18px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
  }
  .hero { padding-top: 56px; }
}

@media (prefers-reduced-motion: reduce) {
  * { animation: none !important; transition: none !important; }
  .reveal { opacity: 1; transform: none; }
}
`;

const buildScript = (title: string, requirementCount: number): string => `// ${title} — interactions natives générées par AstraForge (aucune dépendance)
(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    var yearNode = document.querySelector('[data-year]');
    if (yearNode) {
      yearNode.textContent = String(new Date().getFullYear());
    }

    // Mobile navigation toggle
    var toggle = document.querySelector('[data-nav-toggle]');
    var links = document.querySelector('.nav-links');
    if (toggle && links) {
      toggle.addEventListener('click', function () {
        var open = links.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    // Accessible demo counter (${requirementCount} exigences suivies)
    var counter = document.querySelector('[data-counter]');
    var increment = document.querySelector('[data-counter-increment]');
    if (counter && increment) {
      increment.addEventListener('click', function () {
        var next = Number(counter.getAttribute('data-value') || '0') + 1;
        counter.setAttribute('data-value', String(next));
        counter.textContent = String(next);
      });
    }

    // Contact form validation
    var form = document.querySelector('[data-contact-form]');
    if (form) {
      var status = form.querySelector('.form-status');
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var email = form.querySelector('input[type="email"]');
        var name = form.querySelector('input[name="name"]');
        var message = form.querySelector('textarea[name="message"]');
        var setStatus = function (text, state) {
          if (!status) return;
          status.textContent = text;
          status.setAttribute('data-state', state || 'ok');
        };

        if (!name || name.value.trim().length < 2) {
          setStatus('Merci d’indiquer votre nom (2 caractères minimum).', 'error');
          return;
        }
        if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(email.value)) {
          setStatus('Adresse e-mail invalide.', 'error');
          return;
        }
        if (!message || message.value.trim().length < 10) {
          setStatus('Votre message doit contenir au moins 10 caractères.', 'error');
          return;
        }
        setStatus('Message prêt : merci ' + name.value.trim() + ' !', 'ok');
        form.reset();
      });
    }

    // Scroll reveal
    var revealNodes = document.querySelectorAll('.reveal');
    if ('IntersectionObserver' in window && revealNodes.length > 0) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.15 });
      revealNodes.forEach(function (node) { observer.observe(node); });
    } else {
      revealNodes.forEach(function (node) { node.classList.add('is-visible'); });
    }
  });
})();
`;

/**
 * Static HTML/CSS/JS deliverable — `index.html` + `style.css` + `script.js`.
 * No `ARCHITECTURE.md`, no `src/App.tsx`, no `package.json`.
 */
export function buildStaticHtmlBundle(input: DeliverableInput): Map<string, string> {
  const files = new Map<string, string>();
  const title = input.name.trim() || 'AstraForge — Page statique';
  const requirements = requirementsOf(input);
  const note = input.followUpNote?.trim();

  const cards = requirements
    .slice(0, 6)
    .map(
      (req, index) => `        <article class="card reveal">
          <div class="card-icon" aria-hidden="true">${String(index + 1).padStart(2, '0')}</div>
          <h3>${escapeHtml(req)}</h3>
          <p>Implémenté nativement en HTML sémantique et CSS moderne, sans framework.</p>
        </article>`
    )
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(input.description.slice(0, 155))}" />
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <header class="site-header">
    <nav class="container nav" aria-label="Navigation principale">
      <span class="brand">
        <span class="brand-mark" aria-hidden="true">A</span>
        <span>${escapeHtml(title)}</span>
      </span>
      <div class="nav-links" id="nav-links">
        <a href="#services">Services</a>
        <a href="#contact">Contact</a>
        <a class="btn btn-primary" href="#contact">Démarrer</a>
      </div>
      <button class="btn" type="button" data-nav-toggle aria-expanded="false" aria-controls="nav-links">
        Menu
      </button>
    </nav>
  </header>

  <main>
    <section class="hero">
      <div class="container">
        <span class="eyebrow">Page statique • HTML / CSS / JS natif</span>
        <h1>${escapeHtml(title)}</h1>
        <p class="lead">${escapeHtml(input.description)}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#contact">Nous contacter</a>
          <a class="btn" href="#services">Voir les services</a>
        </div>
        ${
          note
            ? `<p class="lead" style="margin-top:18px;font-size:0.9rem;">Évolution demandée : ${escapeHtml(note)}</p>`
            : ''
        }
      </div>
    </section>

    <section id="services">
      <div class="container">
        <div class="grid">
${cards}
        </div>
      </div>
    </section>

    <section class="contact" id="contact">
      <div class="container">
        <div class="panel">
          <h2 style="margin-top:0;">Parlons de votre projet</h2>
          <p style="color:var(--muted);margin-top:-4px;">
            Ce formulaire est validé côté client en JavaScript natif, sans aucune bibliothèque.
          </p>
          <form class="form-grid" data-contact-form novalidate>
            <div>
              <label for="name">Nom</label>
              <input id="name" name="name" type="text" autocomplete="name" required />
            </div>
            <div>
              <label for="email">E-mail</label>
              <input id="email" name="email" type="email" autocomplete="email" required />
            </div>
            <div style="grid-column:1 / -1;">
              <label for="message">Message</label>
              <textarea id="message" name="message" required></textarea>
            </div>
            <div style="grid-column:1 / -1;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
              <button class="btn btn-primary" type="submit">Envoyer</button>
              <span class="form-status" role="status" aria-live="polite"></span>
            </div>
          </form>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer container">
    <span>© <span data-year>2026</span> ${escapeHtml(title)}</span>
    <span>Généré par AstraForge — zéro framework, zéro build.</span>
  </footer>

  <script src="script.js"></script>
</body>
</html>
`;

  files.set('index.html', html);
  files.set('style.css', buildStylesheet(title));
  files.set('script.js', buildScript(title, requirements.length));
  return files;
}

/** Python deliverable — `main.py` only (compiled with `python3 -m py_compile`). */
export function buildPythonDeliverable(input: DeliverableInput): Map<string, string> {
  const files = new Map<string, string>();
  const title = input.name.trim() || 'AstraForge Python Script';
  const requirements = requirementsOf(input);
  const note = input.followUpNote?.trim();

  const python = `#!/usr/bin/env python3
"""${escapeSingleQuotedPython(title)}

${escapeSingleQuotedPython(input.description)}

Script autonome généré par AstraForge (aucune dépendance externe requise).
Exécution : python3 main.py --name "mon projet"
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from typing import Iterable

REQUIREMENTS: tuple[str, ...] = (
${requirements.map((r) => `    "${escapeDoubleQuoted(r)}",`).join('\n')}
)

EVOLUTION_NOTE: str = "${escapeDoubleQuoted(note || '')}"


@dataclass(frozen=True)
class Task:
    """A single requirement tracked by the script."""

    label: str
    done: bool = False


@dataclass
class Project:
    """In-memory project description."""

    name: str
    description: str
    tasks: list[Task] = field(default_factory=list)

    @property
    def progress(self) -> float:
        if not self.tasks:
            return 1.0
        completed = sum(1 for task in self.tasks if task.done)
        return completed / len(self.tasks)

    def summary(self) -> str:
        return (
            f"{self.name}: {sum(1 for t in self.tasks if t.done)}/{len(self.tasks)} "
            f"tâches terminées ({self.progress * 100:.0f}%)"
        )


def build_project(name: str, labels: Iterable[str]) -> Project:
    """Create a project from the scoped requirements."""
    return Project(
        name=name,
        description="${escapeDoubleQuoted(input.description)}",
        tasks=[Task(label=label) for label in labels],
    )


def render(project: Project) -> str:
    """Render a readable report for the terminal."""
    lines = [f"# {project.name}", "", project.description, "", project.summary(), ""]
    for index, task in enumerate(project.tasks, start=1):
        marker = "[x]" if task.done else "[ ]"
        lines.append(f"{marker} {index}. {task.label}")
    if EVOLUTION_NOTE:
        lines.append("")
        lines.append(f"Évolution demandée : {EVOLUTION_NOTE}")
    return "\\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="${escapeDoubleQuoted(title)}")
    parser.add_argument("--name", default="${escapeDoubleQuoted(title)}", help="Nom affiché du projet")
    parser.add_argument("--done", type=int, default=0, help="Nombre de tâches à marquer terminées")
    args = parser.parse_args(argv)

    project = build_project(args.name, REQUIREMENTS)
    for task in project.tasks[: max(0, args.done)]:
        task.done = True

    print(render(project))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`;

  files.set('main.py', python);
  return files;
}

/** Node.js deliverable — `index.js` only, validated with `node --check`. */
export function buildNodeDeliverable(input: DeliverableInput): Map<string, string> {
  const files = new Map<string, string>();
  const title = input.name.trim() || 'AstraForge Node Script';
  const requirements = requirementsOf(input);
  const note = input.followUpNote?.trim();

  const script = `#!/usr/bin/env node
/**
 * ${escapeTemplate(title)}
 *
 * ${escapeTemplate(input.description)}
 *
 * Script Node.js natif généré par AstraForge — aucune dépendance, aucun bundler.
 * Exécution : node index.js --name "mon projet"
 */
'use strict';

const REQUIREMENTS = ${JSON.stringify(requirements, null, 2)};

const EVOLUTION_NOTE = ${JSON.stringify(note || '')};

function parseArgs(argv) {
  const args = { name: ${JSON.stringify(title)}, done: 0, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const current = argv[i];
    if (current === '--name' && argv[i + 1]) {
      args.name = argv[i + 1];
      i += 1;
    } else if (current === '--done' && argv[i + 1]) {
      args.done = Number.parseInt(argv[i + 1], 10) || 0;
      i += 1;
    } else if (current === '--json') {
      args.json = true;
    }
  }
  return args;
}

function buildProject(name, labels, doneCount) {
  const tasks = labels.map((label, index) => ({
    id: index + 1,
    label,
    done: index < Math.max(0, doneCount),
  }));
  const completed = tasks.filter((task) => task.done).length;
  return {
    name,
    description: ${JSON.stringify(input.description)},
    tasks,
    progress: tasks.length === 0 ? 1 : completed / tasks.length,
  };
}

function render(project) {
  const lines = [
    '# ' + project.name,
    '',
    project.description,
    '',
    project.tasks.filter((task) => task.done).length +
      '/' +
      project.tasks.length +
      ' tâches terminées (' +
      Math.round(project.progress * 100) +
      '%)',
    '',
  ];
  for (const task of project.tasks) {
    lines.push((task.done ? '[x] ' : '[ ] ') + task.id + '. ' + task.label);
  }
  if (EVOLUTION_NOTE) {
    lines.push('', 'Évolution demandée : ' + EVOLUTION_NOTE);
  }
  return lines.join('\\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const project = buildProject(args.name, REQUIREMENTS, args.done);
  if (args.json) {
    process.stdout.write(JSON.stringify(project, null, 2) + '\\n');
    return 0;
  }
  process.stdout.write(render(project) + '\\n');
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { buildProject, render, parseArgs };
`;

  files.set('index.js', script);
  return files;
}

/** Document deliverable — Markdown only, no compilation at all. */
export function buildDocumentDeliverable(input: DeliverableInput): Map<string, string> {
  const files = new Map<string, string>();
  const title = input.name.trim() || 'Document AstraForge';
  const requirements = requirementsOf(input);
  const note = input.followUpNote?.trim();

  const md = `# ${title}

> ${input.description}

${note ? `**Évolution demandée :** ${note}\n` : ''}
## 1. Contexte

${input.description}

## 2. Points clés

${requirements.map((req, index) => `${index + 1}. **${req}**`).join('\n')}

## 3. Utilisation

Ce document est un livrable rédactionnel : il ne nécessite ni installation, ni compilation,
ni exécution de code. Il peut être copié directement dans votre outil de travail.

## 4. Prochaines étapes

- Relire et ajuster le ton,
- Compléter les sections manquantes,
- Publier ou partager le document.

---
_Document rédigé par l'Agent Autonome AstraForge._
`;

  files.set('README.md', md);
  return files;
}

export function buildDeterministicDeliverables(
  stack: TargetStack,
  input: DeliverableInput
): Map<string, string> {
  const plan = input.plan || getStackPlan(stack);
  switch (plan.stack) {
    case 'static-html':
      return buildStaticHtmlBundle(input);
    case 'python-script':
      return buildPythonDeliverable(input);
    case 'node-script':
      return buildNodeDeliverable(input);
    case 'document':
      return buildDocumentDeliverable(input);
    case 'react-app':
    default:
      // React fallback lives in the orchestrator (buildDefaultReactCode).
      return new Map();
  }
}

/** Inline a static deliverable into a single self-contained HTML document (preview). */
export function inlineStaticBundle(files: Map<string, string>): string {
  const html = files.get('index.html') || '';
  const css = files.get('style.css') || '';
  const js = files.get('script.js') || '';
  return inlineStaticFiles(html, css, js);
}

export function inlineStaticFiles(html: string, css: string, js: string): string {
  let output = html;

  if (css.trim()) {
    const linkTag = /<link[^>]+href=["']([^"']*style[^"']*\.css)["'][^>]*>/i;
    if (linkTag.test(output)) {
      output = output.replace(linkTag, `<style>\n${css}\n</style>`);
    } else if (!/<style[\s>]/i.test(output)) {
      output = output.replace(/<\/head>/i, `<style>\n${css}\n</style>\n</head>`);
    }
  }

  if (js.trim()) {
    const scriptTag = /<script[^>]+src=["']([^"']*script[^"']*\.js)["'][^>]*>\s*<\/script>/i;
    if (scriptTag.test(output)) {
      output = output.replace(scriptTag, `<script>\n${js}\n</script>`);
    } else if (!/<script(?![^>]*src=)[\s>]/i.test(output)) {
      output = output.replace(/<\/body>/i, `<script>\n${js}\n</script>\n</body>`);
    }
  }

  return output;
}

