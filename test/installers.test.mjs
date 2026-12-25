import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { build, inFolder, installers } from "./build.js";

test("the scripts know every installer and where to get it", () =>
  inFolder((out) => {
    const result = build(out, { MYCHAT_RELEASES: "someone/app", VERCEL_PROJECT_PRODUCTION_URL: "chat.example.com" });
    assert.equal(result.status, 0, result.stderr);
    const [sh, ps] = ["install.sh", "install.ps1"].map((file) => readFileSync(join(out, file), "utf8"));
    for (const script of [sh, ps]) {
      assert.doesNotMatch(script, /\{\{/);
      assert.match(script, /https:\/\/github\.com\/someone\/app\/releases\/latest\/download/);
      assert.match(script, /SHA256SUMS/);
    }
    for (const name of installers.filter((name) => !name.startsWith("MyChat-win"))) {
      assert.ok(sh.includes(name), `install.sh does not know ${name}`);
    }
    assert.ok(ps.includes('"MyChat-win-$arch.exe"'));
    assert.match(ps, /Get-FileHash \$file -Algorithm SHA256/);
    // -Wait would last until the person closes the app that the installer opens.
    assert.doesNotMatch(ps, /Start-Process[^\n]*-Wait/);
  }));

test("before the first release install.sh stops and says so", () =>
  inFolder((out) => {
    assert.equal(build(out).status, 0);
    const run = spawnSync("sh", [join(out, "install.sh")], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /no published version yet/);
  }));

// Runs install.sh with stand-ins for the commands that would change the computer.
const install = (folder, { damaged = false, system, machine = "x86_64", stubs = {}, env = {} }) => {
  const [bin, files, home] = ["bin", "files", "home"].map((name) => join(folder, name));
  for (const path of [bin, files, home]) mkdirSync(path);
  const contents = "#!/bin/sh\nexit 0\n";
  for (const name of installers) writeFileSync(join(files, name), contents);
  const sum = createHash("sha256").update(damaged ? "other" : contents).digest("hex");
  writeFileSync(join(files, "SHA256SUMS"), installers.map((n) => `${sum}  ${n}\n`).join(""));
  const stub = (name, body) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  stub("uname", `[ "$1" = -s ] && echo ${system} || echo ${machine}`);
  stub("sudo", `echo "sudo $*" >> "${folder}/log"`);
  for (const name of ["sysctl", "pgrep"]) stub(name, "exit 1");
  stub("sw_vers", "echo 15.1");
  stub("open", `echo "open $1" >> "${folder}/log"`);
  stub("hdiutil", `[ "$1" = detach ] || mkdir "$6/MyChat.app"`);
  for (const [name, body] of Object.entries(stubs)) stub(name, body);
  assert.equal(build(join(folder, "out")).status, 0);
  return new Promise((resolve) => {
    let output = "";
    const child = spawn("sh", [join(folder, "out/install.sh")], {
      env: {
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        HOME: home,
        MYCHAT_DOWNLOADS: `file://${files}`,
        ...env,
      },
    });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => (output += part));
    child.on("close", (status) => {
      const log = existsSync(join(folder, "log")) ? readFileSync(join(folder, "log"), "utf8") : "";
      resolve({ status, output, log, home });
    });
  });
};

test("install.sh installs on this Linux system", { skip: process.platform !== "linux" }, () =>
  inFolder(async (folder) => {
    const { status, output, log, home } = await install(folder, { system: "Linux" });
    assert.equal(status, 0, output);
    assert.match(output, /MyChat is installed/);
    // Which of the three ways it takes depends on the system that runs this test.
    if (log === "") {
      assert.ok(existsSync(join(home, ".local/share/mychat/MyChat.AppImage")));
      assert.ok(existsSync(join(home, ".local/share/applications/app.mychat.desktop.desktop")));
    } else {
      assert.match(log, /^sudo (pacman -U|apt-get install) .*MyChat-linux-(x64\.pacman|amd64\.deb)$/m);
    }
  }));

// Not on a Mac: it would replace the installed app.
test("install.sh picks the right Mac version", { skip: process.platform !== "linux" }, () =>
  inFolder(async (folder) => {
    const { status, output, log } = await install(folder, { system: "Darwin", machine: "arm64" });
    assert.equal(status, 0, output);
    assert.match(output, /Downloading MyChat-mac-arm64\.dmg/);
    assert.match(log, /^open .*\/Applications\/MyChat\.app$/m);
  }));

test("install.sh refuses a damaged download", { skip: process.platform !== "linux" }, () =>
  inFolder(async (folder) => {
    const { status, output, log } = await install(folder, { system: "Linux", damaged: true });
    assert.equal(status, 1);
    assert.match(output, /damaged/);
    assert.equal(log, "");
  }));

test("install.sh cut off anywhere does nothing", { skip: process.platform !== "linux" }, () =>
  inFolder((folder) => {
    assert.equal(build(folder, { MYCHAT_RELEASES: "someone/app" }).status, 0);
    const script = readFileSync(join(folder, "install.sh"), "utf8").trimEnd();
    const bin = join(folder, "bin");
    mkdirSync(bin);
    // The first commands main would run.
    writeFileSync(join(bin, "uname"), `#!/bin/sh\ntouch "${folder}/ran"\n`);
    chmodSync(join(bin, "uname"), 0o755);
    const env = { PATH: `${bin}${delimiter}${process.env.PATH}`, HOME: folder };
    for (let end = script.length - 1; end > 0; end -= end > script.length - 10 ? 1 : 150) {
      spawnSync("sh", { input: script.slice(0, end), env });
      assert.equal(existsSync(join(folder, "ran")), false, `cut after ${end} characters`);
    }
  }));

test("a failed copy on a Mac keeps the old app and leaves nothing half done", { skip: process.platform !== "linux" }, () =>
  inFolder(async (folder) => {
    const apps = join(folder, "home/Applications");
    const { status, output } = await install(folder, {
      system: "Darwin",
      machine: "arm64",
      stubs: {
        sw_vers: `mkdir -p "${apps}/MyChat.app"; echo 15.1`,
        cp: 'mkdir "$3"; exit 1',
      },
    });
    assert.equal(status, 1);
    assert.match(output, /MyChat was not installed\. It could not be copied/);
    assert.deepEqual(readdirSync(apps), ["MyChat.app"]);
  }));

for (const [what, getconf, message] of [
  ["a 32-bit system on a 64-bit processor", '[ "$1" = LONG_BIT ] && echo 32 || echo glibc 2.36', /This one is 32-bit/],
  ["a system the app cannot start on", '[ "$1" = LONG_BIT ] && echo 64 || echo glibc 2.31', /too old for MyChat/],
]) {
  test(`install.sh refuses ${what}`, { skip: process.platform !== "linux" }, () =>
    inFolder(async (folder) => {
      const { status, output } = await install(folder, { system: "Linux", stubs: { getconf } });
      assert.equal(status, 1);
      assert.match(output, message);
      assert.doesNotMatch(output, /Downloading/);
    }));
}

for (const [who, id, status] of [
  ["root through sudo", 0, 1],
  // As with `sudo -u someone`, or a session that sudo started.
  ["another account through sudo", 1000, 0],
]) {
  test(`install.sh ${status ? "refuses" : "accepts"} ${who}`, { skip: process.platform !== "linux" }, () =>
    inFolder(async (folder) => {
      const run = await install(folder, {
        system: "Darwin",
        machine: "arm64",
        stubs: { id: `echo ${id}` },
        env: { SUDO_USER: "someone" },
      });
      assert.equal(run.status, status, run.output);
      assert.equal(/without sudo/.test(run.output), status === 1);
    }));
}

test("install.sh refuses a processor without an installer", () =>
  inFolder(async (folder) => {
    const { status, output } = await install(folder, { system: "Linux", machine: "riscv64" });
    assert.equal(status, 1);
    assert.match(output, /no version for this processor/);
  }));
