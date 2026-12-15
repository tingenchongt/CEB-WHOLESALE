export function mountExpiringHighlights(
  root: HTMLElement,
  mount: (root: HTMLElement) => () => void,
  removeSection: () => void,
): () => void {
  let timer = 0;
  let stop: (() => void) | undefined;

  function update() {
    stop?.();
    stop = undefined;
    const now = Date.now();
    let nextExpiry = Infinity;
    for (const node of root.querySelectorAll<HTMLElement>("[data-highlight-expiry]")) {
      const expiresAt = Number(node.dataset.highlightExpiry);
      if (expiresAt <= now) node.remove();
      else nextExpiry = Math.min(nextExpiry, expiresAt);
    }

    if (nextExpiry === Infinity) {
      removeSection();
      return;
    }
    stop = mount(root);
    timer = window.setTimeout(update, nextExpiry - now);
  }

  update();
  return () => {
    clearTimeout(timer);
    stop?.();
  };
}
