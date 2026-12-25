// Makes every <button data-copy="id"> copy the text of the element with that id.
for (const button of document.querySelectorAll("[data-copy]")) {
  const code = document.getElementById(button.dataset.copy);
  const label = button.textContent;
  // Screen readers hear the result from here, because they don't all read a changed button.
  const status = document.createElement("span");
  status.className = "unseen";
  status.setAttribute("role", "status");
  button.after(status);
  let timer;
  const say = (text, announcement) => {
    button.textContent = text;
    status.textContent = announcement;
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = label;
      status.textContent = "";
    }, 2500);
  };
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      say("Copied", "The command is copied.");
    } catch {
      getSelection().selectAllChildren(code);
      say("Selected", "The command is selected. Copy it with your keyboard.");
    }
  });
}
