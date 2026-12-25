// Runs before the page is drawn. Shared links such as /#mac belong to the download page now.
const forward = () => {
  if (/^#(windows|mac|linux)$/.test(location.hash)) location.replace(`/download/${location.hash}`);
};
forward();
addEventListener("hashchange", forward);
document.documentElement.dataset.js = "";
