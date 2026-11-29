const GLOBAL_SELECTOR_RE = /^(?::root|:host|\*|html|body)$/i;
const DARK_SELECTOR_RE =
  /\.dark(?=[\s.:,#[>+~)]|$)|\[data-theme\s*=\s*["']dark["']\]/i;
const INTERACTIVE_PSEUDO_RE =
  /:(?:hover|focus|focus-within|focus-visible|active)\b|::-webkit-scrollbar/i;
const STRUCTURAL_PSEUDO_ELEMENT_RE =
  /::?(?:before|after|placeholder|selection|backdrop|marker|first-line|first-letter)/gi;

function splitSelectorList(selectorText: string): string[] {
  const selectors: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let start = 0;

  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i];
    if (ch === "\\" && i + 1 < selectorText.length) {
      i++;
      continue;
    }
    if (ch === "(") parenDepth++;
    else if (ch === ")" && parenDepth > 0) parenDepth--;
    else if (ch === "[") bracketDepth++;
    else if (ch === "]" && bracketDepth > 0) bracketDepth--;
    else if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      const part = selectorText.slice(start, i).trim();
      if (part) selectors.push(part);
      start = i + 1;
    }
  }

  const tail = selectorText.slice(start).trim();
  if (tail) selectors.push(tail);
  return selectors;
}

function filterMatchingSelectors(
  selectorText: string,
  rootEl: HTMLElement,
): string | null {
  const matched: string[] = [];

  for (const rawSelector of splitSelectorList(selectorText)) {
    if (DARK_SELECTOR_RE.test(rawSelector)) continue;
    if (INTERACTIVE_PSEUDO_RE.test(rawSelector)) continue;

    const cleanSelector = rawSelector
      .replace(STRUCTURAL_PSEUDO_ELEMENT_RE, "")
      .trim();

    if (!cleanSelector || GLOBAL_SELECTOR_RE.test(cleanSelector)) {
      matched.push(rawSelector);
      continue;
    }

    try {
      if (
        rootEl.matches(cleanSelector) ||
        rootEl.querySelector(cleanSelector) !== null
      ) {
        matched.push(rawSelector);
      }
    } catch {
      // Ignore browser-specific selectors that querySelector cannot evaluate.
    }
  }

  return matched.length > 0 ? matched.join(", ") : null;
}

function getGroupingHeader(rule: CSSRule): string {
  const typedRule = rule as CSSRule & {
    name?: string;
    conditionText?: string;
    media?: { mediaText?: string };
  };

  if (typeof typedRule.name === "string" && !typedRule.media) {
    return `@layer ${typedRule.name}`.trim();
  }

  const openBrace = rule.cssText?.indexOf("{") ?? -1;
  if (openBrace >= 0) {
    return rule.cssText.slice(0, openBrace).trim();
  }

  if (typedRule.media?.mediaText) {
    return `@media ${typedRule.media.mediaText}`;
  }
  if (typedRule.conditionText) {
    return `@supports ${typedRule.conditionText}`;
  }
  return "";
}

function collectRules(
  rules: ArrayLike<CSSRule>,
  rootEl: HTMLElement,
  preserveAllNonDark: boolean,
): string[] {
  const chunks: string[] = [];

  for (const rule of Array.from(rules)) {
    const cssText = rule.cssText || "";
    // Skip @import (type 3) and @keyframes (type 7) for self-contained static print HTML.
    if (rule.type === 3 || rule.type === 7 || cssText.startsWith("@keyframes")) {
      continue;
    }

    if (rule.type === 5 || cssText.startsWith("@property")) {
      if (cssText) chunks.push(cssText);
      continue;
    }

    // Check style rules before grouping at-rules because modern browsers expose
    // `cssRules` on CSSStyleRule (for CSS nesting), often with length 0.
    const styleRule = rule as CSSRule & { selectorText?: string };
    if (typeof styleRule.selectorText === "string") {
      if (preserveAllNonDark) {
        const nonDark = splitSelectorList(styleRule.selectorText).filter(
          (selector) => !DARK_SELECTOR_RE.test(selector),
        );
        if (nonDark.length > 0 && cssText) {
          chunks.push(cssText);
        }
        continue;
      }

      const matchedSelectors = filterMatchingSelectors(
        styleRule.selectorText,
        rootEl,
      );
      if (matchedSelectors && cssText) {
        const bodyStart = cssText.indexOf("{");
        if (bodyStart >= 0) {
          chunks.push(`${matchedSelectors}${cssText.slice(bodyStart)}`);
        }
      }
      continue;
    }

    const maybeGroup = rule as CSSRule & { cssRules?: ArrayLike<CSSRule> };
    if (maybeGroup.cssRules) {
      const header = getGroupingHeader(rule);
      if (
        !header ||
        /prefers-color-scheme:\s*dark/i.test(header) ||
        /^@media\s*\(hover:\s*hover\)/i.test(header)
      ) {
        continue;
      }

      const nextPreserveAll =
        preserveAllNonDark ||
        /^@layer\s+(?:properties|theme|base)\b/i.test(header);
      const childChunks = collectRules(
        maybeGroup.cssRules,
        rootEl,
        nextPreserveAll,
      );
      if (childChunks.length > 0) {
        chunks.push(`${header}{${childChunks.join("")}}`);
      }
      continue;
    }

    // CSSLayerStatementRule (`@layer components;`) and other bare rules
    if (cssText && !/^@layer\s+[^;{]+;\s*$/i.test(cssText)) {
      chunks.push(cssText);
    }
  }

  return chunks;
}

/**
 * Collects compiled Tailwind CSS variables, base resets, and matching utility/component rules
 * so static HTML snapshots render identically in headless PDF generators.
 */
export function collectPrintableCss(
  rootEl: HTMLElement,
  styleSheets?: Iterable<CSSStyleSheet>,
): string {
  const sheets =
    styleSheets ??
    (typeof document !== "undefined" ? Array.from(document.styleSheets) : []);
  const collected: string[] = [];

  for (const sheet of Array.from(sheets)) {
    let rules: ArrayLike<CSSRule>;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    collected.push(...collectRules(rules, rootEl, false));
  }

  if (collected.length === 0) return "";

  return [
    ...collected,
    "#cv-print-area{box-shadow:none !important;border-radius:0 !important;margin:0 auto !important;transform:none !important;}",
  ].join("");
}

/**
 * Clones the CV canvas into standalone HTML + scoped CSS for backend Puppeteer PDF export.
 */
export function buildStaticPrintHtml(
  rootEl: HTMLElement,
  styleSheets?: Iterable<CSSStyleSheet>,
): string {
  const clone = rootEl.cloneNode(true) as HTMLElement;
  clone.style.transform = "none";
  clone.style.margin = "0 auto";
  clone.style.boxShadow = "none";
  clone.style.borderRadius = "0";
  clone.classList?.remove?.("shadow-2xl", "rounded-md", "transition-all");

  clone
    .querySelectorAll(
      '.print\\:hidden, button, [role="toolbar"], [data-toolbar], [data-cv-empty-entry="true"]',
    )
    .forEach((el) => el.remove());

  const liveInputs = Array.from(
    rootEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "input, textarea",
    ),
  ).filter((input) => !input.closest('[data-cv-empty-entry="true"]'));
  const cloneInputs = clone.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement
  >("input, textarea");

  cloneInputs.forEach((input, index) => {
    const liveInput = liveInputs[index];
    const isTextarea = input.tagName === "TEXTAREA";
    const replacement = clone.ownerDocument.createElement(
      isTextarea ? "div" : "span",
    );

    replacement.className = input.className
      .replace(/border-[^\s]+/g, "")
      .replace(/focus:[^\s]+/g, "")
      .replace(/hover:[^\s]+/g, "");
    replacement.style.cssText = input.style.cssText;
    replacement.style.border = "none";
    replacement.style.outline = "none";
    replacement.style.background = "transparent";
    replacement.style.boxShadow = "none";
    replacement.style.display = isTextarea ? "block" : "inline-block";
    replacement.style.whiteSpace = "pre-wrap";
    replacement.style.wordBreak = "break-word";
    if (isTextarea) {
      replacement.style.height = "auto";
      replacement.style.overflow = "visible";
    } else if (replacement.style.width.endsWith("ch")) {
      replacement.style.width = "auto";
    }

    const textVal = liveInput
      ? liveInput.value
      : input.value || input.getAttribute("value") || "";
    replacement.textContent = textVal;

    input.parentNode?.replaceChild(replacement, input);
  });

  const css = collectPrintableCss(clone, styleSheets);
  return css ? `<style>${css}</style>${clone.outerHTML}` : clone.outerHTML;
}
