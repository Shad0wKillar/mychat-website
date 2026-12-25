import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { build, inFolder, installers, root } from "./build.js";

const published = { MYCHAT_RELEASES: "someone/app", VERCEL_PROJECT_PRODUCTION_URL: "chat.example.com" };
const downloads = "https://github.com/someone/app/releases/latest/download";
const pages = { "/": "index.html", "/download/": "download/index.html", "/404": "404.html" };

const built = (env, check) =>
  inFolder((out) => {
    const result = build(out, env);
    assert.equal(result.status, 0, result.stderr);
    return check((file) => readFileSync(join(out, file), "utf8"), out);
  });

test("every page is where its address says, with nothing left to fill in", () =>
  built(published, (read, out) => {
    for (const file of Object.values(pages)) {
      const page = read(file);
      assert.doesNotMatch(page, /\{\{|\}\}/, file);
      assert.match(page, /<h1>/, file);
      assert.match(page, /<title>.*MyChat.*<\/title>/, file);
    }
    assert.match(read("index.html"), /rel="canonical" href="https:\/\/chat\.example\.com\/"/);
    assert.match(read("download/index.html"), /rel="canonical" href="https:\/\/chat\.example\.com\/download\/"/);
    for (const file of ["install.sh", "install.ps1"]) assert.ok(existsSync(join(out, file)), file);
    assert.equal(existsSync(join(out, "installers")), false);
  }));

test("the download page links to every installer and the checksums", () =>
  built(published, (read) => {
    const page = read("download/index.html");
    for (const name of [...installers, "SHA256SUMS"]) {
      assert.ok(page.includes(`href="${downloads}/${name}"`), name);
    }
    // The button swaps to these names on an unusual processor.
    for (const [, name] of page.matchAll(/data-other="([^"]+)"/g)) assert.ok(installers.includes(name), name);
    assert.match(page, /curl -fsSL https:\/\/chat\.example\.com\/install\.sh \| sh/);
    assert.match(page, /irm https:\/\/chat\.example\.com\/install\.ps1 \| iex/);
    assert.doesNotMatch(page, /isn’t published yet/);
    assert.doesNotMatch(page, /\sdisabled/);
  }));

test("the release file list matches the app's packager", () => {
  const listed = JSON.parse(readFileSync(join(root, "src/installers/release-files.json"), "utf8"));
  assert.deepEqual(listed.toSorted(), [...installers, "SHA256SUMS"].toSorted());
});

test("without a release repository the pages say so and nothing pretends to download", () =>
  built({}, (read) => {
    const page = read("download/index.html");
    assert.match(page, /data-state="unpublished"/);
    assert.match(page, /isn’t published yet/);
    assert.match(read("index.html"), /isn’t published yet/);
    assert.doesNotMatch(page, /href="[^"]*(MyChat-|SHA256SUMS)/);
    for (const [button] of page.matchAll(/<button[^>]*data-copy[^>]*>/g)) assert.match(button, /\sdisabled/);
  }));

test("links and files inside the site exist", () =>
  built(published, (read, out) => {
    const ids = (file) => new Set([...read(file).matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
    for (const [address, file] of Object.entries(pages)) {
      const page = read(file);
      const all = [...page.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
      assert.equal(new Set(all).size, all.length, `${file} uses an id twice`);
      for (const [, link] of page.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
        if (/^https?:/.test(link)) continue;
        const { pathname, hash } = new URL(link, `http://site${address}`);
        const target = pages[pathname] ?? pathname.slice(1);
        assert.ok(existsSync(join(out, target)), `${file} links to ${link}`);
        if (hash) assert.ok(ids(target).has(hash.slice(1)), `${file} links to ${link}`);
      }
      for (const [, names] of page.matchAll(/\s(?:aria-labelledby|data-copy)="([^"]+)"/g)) {
        for (const name of names.split(" ")) assert.ok(all.includes(name), `${file} refers to #${name}`);
      }
    }
    assert.ok(existsSync(join(out, "assets/images/share.png")));
  }));

test("shared links open the right guide", () =>
  built(published, (read) => {
    const forwarded = (hash) => {
      let target;
      runInNewContext(read("assets/home/early.js"), {
        location: { hash, replace: (address) => (target = address) },
        document: { documentElement: { dataset: {} } },
        addEventListener: () => {},
      });
      return target;
    };
    const opened = (hash, userAgent) => {
      const dataset = {};
      runInNewContext(read("assets/download/early.js"), {
        location: { hash },
        navigator: { userAgent },
        document: { documentElement: { dataset } },
      });
      return dataset.system;
    };
    for (const system of ["windows", "mac", "linux"]) {
      assert.equal(forwarded(`#${system}`), `/download/#${system}`);
      assert.equal(opened(`#${system}`, "Windows NT 10.0"), system);
      // Without JavaScript the start page still has something to scroll to.
      assert.match(read("index.html"), new RegExp(`id="${system}"`));
    }
    assert.equal(forwarded("#questions"), undefined);
    assert.equal(opened("", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "windows");
    assert.equal(opened("", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "mac");
    assert.equal(opened("", "Mozilla/5.0 (X11; Linux x86_64)"), "linux");
    assert.equal(opened("#linux-files", "Windows NT 10.0"), "linux");
  }));

test("phones and tablets are told that MyChat needs a computer", () =>
  built(published, (read) => {
    const isPhone = (userAgent, maxTouchPoints) => {
      const dataset = {};
      runInNewContext(read("assets/download/early.js"), {
        location: { hash: "" },
        navigator: { userAgent, maxTouchPoints },
        document: { documentElement: { dataset } },
      });
      return "phone" in dataset;
    };
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
    assert.equal(isPhone(mac, 5), true, "iPad");
    assert.equal(isPhone("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", 5), true, "iPad, mobile site");
    assert.equal(isPhone("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), true);
    assert.equal(isPhone("Mozilla/5.0 (Linux; Android 10; K)", 5), true);
    assert.equal(isPhone(mac, 0), false);
    assert.equal(isPhone("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10), false, "PC with a touch screen");
  }));

// The Content-Security-Policy in vercel.json blocks these, and the page would look broken only once online.
test("no page has inline scripts or styles, or loads from elsewhere", () =>
  built(published, (read) => {
    for (const file of Object.values(pages)) {
      const page = read(file);
      assert.doesNotMatch(page, /<style|\sstyle="|\son\w+="/, file);
      assert.doesNotMatch(page, /<script(?![^>]*\ssrc="\/)/, file);
      assert.doesNotMatch(page, /<(?:img|script|link rel="stylesheet")[^>]*(?:src|href)="https?:/, file);
    }
  }));

test("every page folder has a page.json", () => {
  for (const name of readdirSync(join(root, "src/pages"))) {
    const page = JSON.parse(readFileSync(join(root, "src/pages", name, "page.json"), "utf8"));
    for (const field of ["title", "description", "output"]) assert.ok(page[field], `${name}: ${field}`);
  }
});

test("an address without encryption stops the build", () =>
  inFolder((folder) => {
    for (const part of ["build.mjs", "src"]) cpSync(join(root, part), join(folder, part), { recursive: true });
    for (const [url, status] of [["http://example.com", 1], ["https://example.com", 0], ["http://localhost:3000", 0]]) {
      writeFileSync(join(folder, "site.config.json"), JSON.stringify({ releases: "", url }));
      assert.equal(spawnSync(process.execPath, [join(folder, "build.mjs"), join(folder, "out")]).status, status, url);
    }
  }));

test("a wrong repository name stops the build", () =>
  inFolder((out) => assert.notEqual(build(out, { MYCHAT_RELEASES: "https://github.com/a/b" }).status, 0)));
