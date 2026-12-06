export interface GalleryBrand {
  name: string;
  id: string;
  href: string;
  logo: string;
  /** False hides a brand from published surfaces. Omitted brands stay published. */
  published?: boolean;
}

/** One entry per published brand, in Brands-page order. Duplicate names are ignored. */
export function uniquePublishedBrands(brands: readonly GalleryBrand[]): GalleryBrand[] {
  const seen = new Set<string>();
  const unique: GalleryBrand[] = [];
  for (const brand of brands) {
    if (brand.published === false) continue;
    const key = brand.name.trim().toLowerCase() || brand.id.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(brand);
  }
  return unique;
}

/** Colored versions of the supplied brand artwork, so the marks read on white cards. */
export const galleryBrands: GalleryBrand[] = [
  ["Acer", "acer", "https://www.acer.com/us-en"],
  ["Nintendo", "nintendo", "https://www.nintendo.com/us/"],
  ["Amazon", "amazon", "https://www.amazon.com/"],
  ["HP", "hp", "https://www.hp.com/us-en/home.html"],
  ["Apple", "apple", "https://www.apple.com/"],
  ["Roku", "roku", "https://www.roku.com/"],
  ["ASUS", "asus", "https://www.asus.com/us/"],
  ["Lenovo", "lenovo", "https://www.lenovo.com/us/en/"],
  ["Sony", "sony", "https://www.sony.com/"],
  ["Starlink", "starlink", "https://www.starlink.com/"],
  ["Meta", "meta", "https://www.meta.com/"],
  ["Dell", "dell", "https://www.dell.com/en-us"],
  ["Microsoft", "microsoft", "https://www.microsoft.com/"],
  ["MSI", "msi", "https://www.msi.com/"],
  ["Garmin", "garmin", "https://www.garmin.com/"],
].map(([name, id, href]) => ({
  name,
  id,
  href,
  logo: `/brands/color/${id}.png`,
}));
