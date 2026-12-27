export const copyToClipboard = async (text: string) => {
  if (!text) return false;
  if (window.isSecureContext)
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.readOnly = true;
    area.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0";
    document.body.append(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    // oxlint-disable-next-line typescript/no-deprecated
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
};
export const copyLocationHandler = (setCopied: (value: boolean) => void) => async () => {
  if (await copyToClipboard(window.location.href)) {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  } else alert("リンクをコピーできませんでした");
};
