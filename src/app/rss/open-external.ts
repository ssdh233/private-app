"use client";

/**
 * Opens an external link in the browser itself, never in the in-app web view that an
 * installed PWA uses for out-of-scope links. iOS (17+): the x-safari-https:// scheme.
 * Elsewhere the default (target=_blank) already goes to the browser.
 * Use as the onClick of an <a target="_blank">.
 */
export function openExternal(e: React.MouseEvent<HTMLAnchorElement>) {
  const href = e.currentTarget.href;
  if (!/^https?:\/\//i.test(href)) return;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    matchMedia("(display-mode: standalone)").matches;
  if (!ios || !standalone) return;
  e.preventDefault();
  window.location.href = `x-safari-${href}`;
}
