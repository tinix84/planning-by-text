// The interactive page of a simulation: one file that runs the same checks and the same simulation in the browser.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { networkStyle } from "./brief-view.ts";
import { forecastStyle } from "./forecast-view.ts";
import { workBody, workStyle } from "./work-assets.ts";

const MODULES = ["dates", "parse", "competencies", "compile", "schedule", "brief", "pert", "forecast", "forecast-view", "brief-view", "simulate", "work-edit", "work-page"]; // each one after what it imports

/** The modules as one script. Each keeps its own scope and hands over what it exports. */
export function bundle(): string {
  const emit = process.emitWarning;
  process.emitWarning = () => {}; // Node calls the type stripper experimental on every use
  try {
    return MODULES.map((name) => {
      const js = stripTypeScriptTypes(readFileSync(new URL(`./${name}.ts`, import.meta.url), "utf8"));
      const names = [...js.matchAll(/^export (?:const|let|function|class) (\w+)/gm)].map((m) => m[1]);
      const body = js.replace(/^import\s*\{([^}]*)\}\s*from "\.\/([\w-]+)\.ts";/gm, (_, what, from) => `const {${what}} = modules["${from}"];`).replace(/^export /gm, "");
      if (/^import\b/m.test(body)) throw new Error(`${name}.ts has an import that the page cannot use`);
      return `modules["${name}"] = (() => {\n${body}\nreturn { ${names.join(", ")} };\n})();`;
    }).join("\n");
  } finally { process.emitWarning = emit; }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function workPage(title: string, brief: string, sim: string, briefFile: string, simFile: string): string {
  const data = JSON.stringify({ brief, sim, briefFile, simFile }).replaceAll("<", "\\u003c");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}: plan from the end</title>
<meta name="claude:search" content="An interactive project plan that starts at the goal and works backward. Blocks are as tall as the time they take, the biggest are numbered, and changes or edited steps recalculate the date at once. Also shows the PERT network.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;600;800&display=swap">
<style>${workStyle}${networkStyle}${forecastStyle}</style></head><body>
${workBody}
<script id="data" type="application/json">${data}</script>
<script type="module">
const modules = {};
${bundle().replaceAll("</script", "<\\/script")}
</script></body></html>
`;
}
