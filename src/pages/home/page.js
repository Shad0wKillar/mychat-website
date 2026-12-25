import { makeTabs } from "/assets/scripts/tabs.js";

const { select, tabs } = makeTabs(document.querySelector(".asks nav"));
for (const scene of document.querySelectorAll(".scene")) {
  scene.tabIndex = 0;
  scene.removeAttribute("data-later");
}
select(tabs[0]);
