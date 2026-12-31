import { DEFAULT_FONT_FAMILY } from "@repo/canvas-engine";
// Puts the font on every page that draws with it.
import "../landing/fonts";

/** Waits for the font, but not for long: a canvas without it still works. */
export const loadCanvasFont = () =>
  Promise.race([
    document.fonts.load(`20px ${DEFAULT_FONT_FAMILY}`).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]);

const NAME = DEFAULT_FONT_FAMILY.split(",")[0]!.replaceAll('"', "");

function fontAddress() {
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // Added by a browser extension, and not ours to read.
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const read = (name: string) => rule.style.getPropertyValue(name);
      if (read("font-family").replaceAll(/["']/g, "").trim() !== NAME) continue;
      // The part with the Latin letters and digits.
      if (!/U\+(?:0{1,4}-|\?\?)/i.test(read("unicode-range"))) continue;
      const url = /url\(["']?([^"')]+)/.exec(read("src"))?.[1];
      if (url) return new URL(url, sheet.href ?? location.href);
    }
  }
  return null;
}

async function readFontFace() {
  const address = fontAddress();
  const response = address && (await fetch(address));
  if (!response?.ok) throw new Error("The font could not be read.");
  const blob = await response.blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return `@font-face{font-family:"${NAME}";src:url(${data})}`;
}

let fontFace: Promise<string> | undefined;
/**
 * The font as a rule to put in an SVG, which cannot use the fonts of the page.
 * Empty when it cannot be read: the text then shows in another font.
 */
export function canvasFontFace() {
  fontFace ??= readFontFace().catch(() => {
    fontFace = undefined;
    return "";
  });
  return fontFace;
}
