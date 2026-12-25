// Runs before the page is drawn, so the visitor never sees the guides for the other systems flash by.
{
  const agent = navigator.userAgent;
  const linked = /^#(windows|mac|linux)$/.exec(location.hash)?.[1];
  // The table of Linux files has its own address.
  const detected = /Mac|iPhone/.test(agent) ? "mac" : /Linux|X11/.test(agent) && !/Android/.test(agent) ? "linux" : "windows";
  const root = document.documentElement;
  root.dataset.detected = detected;
  root.dataset.system = linked ?? (location.hash === "#linux-files" ? "linux" : detected);
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/Android|iPhone|iPad/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1)) root.dataset.phone = "";
}
