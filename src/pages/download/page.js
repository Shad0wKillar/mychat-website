import "/assets/scripts/copy.js";
import { makeTabs } from "/assets/scripts/tabs.js";

const root = document.documentElement;
let ready = false;

const { select, tabs } = makeTabs(document.querySelector(".systems"), (tab) => {
  root.dataset.system = tab.hash.slice(1);
  // Keeps the address ready to share. Not a real jump, which would scroll past the download button.
  if (ready) history.replaceState(null, "", tab.hash);
});
const tabFor = (hash) => tabs.find((tab) => tab.hash === hash);

select(tabFor(`#${root.dataset.system}`));
ready = true;
addEventListener("hashchange", () => {
  const tab = tabFor(location.hash);
  if (tab) select(tab);
});

document.querySelector(".phone").hidden = !("phone" in root.dataset);

// Chrome and Edge tell the processor. Safari and Firefox do not, so the text next to the button explains.
navigator.userAgentData?.getHighEntropyValues(["architecture"]).then(({ architecture }) => {
  const { detected } = root.dataset;
  const unusual = { windows: "arm", mac: "x86" }[detected];
  if (!unusual || architecture !== unusual) return;
  const panel = document.getElementById(detected);
  const button = panel.querySelector("[data-other]");
  const { other, otherLabel } = button.dataset;
  if (button.href) button.href = button.href.replace(/[^/]+$/, other);
  button.textContent = otherLabel;
  for (const name of panel.querySelectorAll("[data-filename]")) name.textContent = other;
  for (const text of panel.querySelectorAll("[data-build]")) text.hidden = text.dataset.build !== "other";
});
