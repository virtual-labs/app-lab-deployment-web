// Copies text to the clipboard. Call it inside the click, before opening a
// new tab: the browser only lets a page copy while it has the focus.
export async function copyText(text) {
  // 1. The old way works straight away, inside the click.
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    if (ok) return true;
  } catch (error) {
    // fall through to the clipboard API
  }
  // 2. The clipboard API.
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    return false;
  }
}

// Copies the text, then opens the link in a new tab. Returns a message to
// show: copied and opened, copied but blocked, or not copied.
export async function copyAndOpen(text, url) {
  const ok = await copyText(text);
  if (!ok) return { ok: false, text: "Could not copy by itself: select the text and copy it (Ctrl+C), then open the issue from the link." };
  const tab = window.open(url, "_blank");
  if (tab) tab.opener = null; // the issue page gets no handle back to this app
  return tab
    ? { ok: true, text: "Copied. Paste it in the comment box on the issue (Ctrl+V), check it, then choose Comment." }
    : { ok: true, text: "Copied, but the issue did not open: allow pop-ups for this site, or open it from the link." };
}
