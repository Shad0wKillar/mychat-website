// Turns src/ into dist/. Every folder in src/pages becomes one page. README.md explains the tags.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = import.meta.dirname;
const src = join(root, "src");
const out = process.argv[2] ?? join(root, "dist");
const read = (path) => readFileSync(join(src, path), "utf8");
const write = (path, text) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), text);
};

// The two addresses that depend on where things live.
const config = JSON.parse(readFileSync(join(root, "site.config.json"), "utf8"));
const releases = process.env.MYCHAT_RELEASES ?? config.releases;
if (releases && !/^[\w.-]+\/[\w.-]+$/.test(releases)) {
  throw new Error(`"releases" must look like owner/repository, not "${releases}".`);
}
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = config.url || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");
// The one-line installers run what this address sends, so it must be encrypted.
if (!/^(https:\/\/[\w.:-]+|http:\/\/localhost(:\d+)?)$/.test(site)) {
  throw new Error(`"url" must look like https://example.com, not "${site}".`);
}
const downloads = releases ? `https://github.com/${releases}/releases/latest/download` : "";
const state = releases ? "published" : "unpublished";
const releaseFiles = JSON.parse(read("installers/release-files.json"));

const include = (text) =>
  text.replace(/\{\{> ([\w./-]+)\}\}/g, (_, path) => include(read(path).trimEnd()));

const fill = (text, values, where) =>
  text
    .replace(/\{\{#(published|unpublished)\}\}([^]*?)\{\{\/\1\}\}/g, (_, wanted, inner) =>
      wanted === state ? inner : "",
    )
    .replace(/\{\{([^{}]*)\}\}/g, (tag, name) => {
      if (name in values) return values[name];
      const [kind, value] = name.split(":");
      if (kind === "current") return value === values.PAGE ? 'aria-current="page"' : "";
      if (kind === "file") {
        if (!releaseFiles.includes(value)) throw new Error(`${where}: ${value} is not a release file.`);
        // Before the first release there is nothing to link to, so the link is switched off.
        return releases ? `data-file href="${downloads}/${value}"` : 'data-file role="link" aria-disabled="true"';
      }
      throw new Error(`${where}: unknown tag ${tag}`);
    });

const buildPage = (name) => {
  const folder = `pages/${name}`;
  const page = JSON.parse(read(`${folder}/page.json`));
  const route = `/${page.output.replace(/index\.html$/, "")}`;
  const has = (file) => existsSync(join(src, folder, file));
  const assets = `/assets/${name}`;
  for (const file of readdirSync(join(src, folder)).filter((file) => /\.(css|js)$/.test(file))) {
    write(`${assets}/${file}`, read(`${folder}/${file}`));
  }
  const head = [
    has("page.css") && `<link rel="stylesheet" href="${assets}/page.css" />`,
    has("early.js") && `<script src="${assets}/early.js"></script>`,
    has("page.js") && `<script src="${assets}/page.js" type="module"></script>`,
  ];
  const html = read("layout/page.html").replace("{{CONTENT}}", () => read(`${folder}/index.html`).trimEnd());
  write(
    page.output,
    fill(
      include(html),
      {
        SITE: site,
        STATE: state,
        PAGE: name,
        TITLE: page.title,
        DESCRIPTION: page.description,
        ADDRESS: site + route,
        HEAD: head.filter(Boolean).join("\n    "),
      },
      folder,
    ),
  );
};

rmSync(out, { recursive: true, force: true });
cpSync(join(src, "assets"), join(out, "assets"), { recursive: true });
cpSync(join(src, "scripts"), join(out, "assets/scripts"), { recursive: true });
write("assets/site.css", ["tokens", "base", "components"].map((name) => read(`styles/${name}.css`)).join("\n"));
for (const file of ["install.sh", "install.ps1"]) {
  write(file, fill(read(`installers/${file}`), { SITE: site, DOWNLOADS: downloads }, file));
}
for (const name of readdirSync(join(src, "pages"))) buildPage(name);

console.log(`Built ${out} for ${site}, downloads from ${releases || "nowhere yet"}.`);
if (!releases) console.warn('Set "releases" in site.config.json to turn the downloads on.');
