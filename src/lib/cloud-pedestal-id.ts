let sequence = 0;

/** Stable gradient ids for one pedestal. A key keeps them unique across instances. */
export function cloudPedestalIds(key?: string) {
  const base = key
    ? `cp-${key.replace(/[^a-zA-Z0-9_-]/g, "")}`
    : `cp-pedestal-${++sequence}`;
  return {
    top: `${base}-top`,
    left: `${base}-left`,
    right: `${base}-right`,
    glow: `${base}-glow`,
  };
}
