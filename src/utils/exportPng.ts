/**
 * One-click PNG export for on-theme cards (goals, heatmap, provinces, wall).
 *
 * html-to-image serialises the node into an SVG foreignObject, which loses
 * :root-level custom properties — every colour token on this site lives in
 * one, so we copy the whole custom-property set onto the clone via `style`.
 * The html-to-image chunk arrives only on first export, keeping it out of
 * the main bundle.
 */

const collectThemeVars = (): Record<string, string> => {
  const computed = getComputedStyle(document.documentElement);
  const vars: Record<string, string> = {};
  Object.keys(computed).forEach((key) => {
    if (key.startsWith('--')) {
      const value = computed.getPropertyValue(key);
      if (value) vars[key] = value;
    }
  });
  return vars;
};

export const downloadElementPng = async (
  element: HTMLElement,
  filename: string
): Promise<void> => {
  const { toPng } = await import('html-to-image');
  const themeVars = collectThemeVars();
  const style = getComputedStyle(element);
  const background =
    style.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? style.backgroundColor
      : themeVars['--bg'] ||
        getComputedStyle(document.body).backgroundColor ||
        '#ffffff';

  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: background,
    style: themeVars,
    filter: (node) =>
      !(node instanceof HTMLElement && node.dataset.exportUi === '1'),
  });

  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = `${filename}-${new Date().toISOString().slice(0, 10)}.png`;
  anchor.click();
};
