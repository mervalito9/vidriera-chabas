// Arma la web en web/dist: copia web/public, genera assets/app.js con esbuild y copia index.html.
// Uso: npm run build      (o npm run build -- --watch para que se rearme sola mientras editás)
//      npm run build -- --vista-previa   arma web/dist-vista-previa: funciona sin backend, con avisos de ejemplo
import { build, context } from "esbuild";
import { cpSync, rmSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const raiz = new URL("..", import.meta.url).pathname;
const mirar = process.argv.includes("--watch");
const vistaPrevia = process.argv.includes("--vista-previa");
const dist = `${raiz}web/${vistaPrevia ? "dist-vista-previa" : "dist"}`;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(`${raiz}web/public`, dist, { recursive: true });
copyFileSync(`${raiz}web/index.html`, `${dist}/index.html`);

// Versión de cada archivo según su contenido: si cambia, los navegadores bajan el nuevo en vez de usar la copia guardada.
const huella = (ruta) => createHash("sha256").update(readFileSync(ruta)).digest("hex").slice(0, 10);

const opciones = {
  entryPoints: [`${raiz}web/src/main.tsx`],
  outdir: `${dist}/assets`,
  entryNames: "app",
  chunkNames: "partes/[name]-[hash]",
  bundle: true,
  splitting: true,
  format: "esm",
  target: ["es2020"],
  jsx: "automatic",
  minify: !mirar,
  sourcemap: mirar,
  legalComments: "none",
  define: { "process.env.NODE_ENV": JSON.stringify(mirar ? "development" : "production"), __VISTA_PREVIA__: String(vistaPrevia),
    // Los estilos del panel van aparte: solo los baja quien entra al panel.
    __DISENO_CSS__: JSON.stringify(`assets/diseno.css?v=${huella(`${raiz}web/public/assets/diseno.css`)}`),
    __MIO_CSS__: JSON.stringify(`assets/mio.css?v=${huella(`${raiz}web/public/assets/mio.css`)}`),
    __PANEL_CSS__: JSON.stringify(`assets/panel.css?v=${huella(`${raiz}web/public/assets/panel.css`)}`),
  },
  logLevel: "info",
};

if (mirar) {
  const ctx = await context(opciones);
  await ctx.watch();
} else {
  const armado = await build({ ...opciones, metafile: true });
  const version = (archivo) => huella(`${dist}/assets/${archivo}`);
  if (!vistaPrevia) {
    // La página puede estar en /a/12: las imágenes van desde la raíz.
    for (const f of Object.keys(armado.metafile.outputs)) { const r = `${raiz}${f}`.replace(/^.*?web\//, `${raiz}web/`); writeFileSync(r, readFileSync(r, "utf8").replace(/(["'`])assets\/(img|panel|diseno|mio)/g, "$1/assets/$2")); }
  }
  // Los pedazos que app.js necesita sí o sí se avisan de entrada: si no, el celular recién los descubre después de leer app.js.
  const principal = Object.entries(armado.metafile.outputs).find(([n]) => n.endsWith("assets/app.js"))[1];
  const partes = principal.imports.filter((i) => i.kind === "import-statement").map((i) => i.path.split("/").pop());
  const antes = [...partes.map((p) => `<link rel="modulepreload" href="assets/partes/${p}">`), ...["regular", "extrabold"].map((f) => `<link rel="preload" as="font" type="font/woff2" href="assets/fonts/inter-${f}.woff2" crossorigin>`)].join("\n");
  const html = readFileSync(`${dist}/index.html`, "utf8")
    .replace('<link rel="stylesheet"', `${antes}\n<link rel="stylesheet"`)
    .replace('href="assets/style.css"', `href="assets/style.css?v=${version("style.css")}"`)
    .replace('src="assets/app.js"', `src="assets/app.js?v=${version("app.js")}"`);
  writeFileSync(`${dist}/index.html`, html);
}
