/** Homepage hero configuration. Leave price empty for a quote-only offer. Set slug to "" when no public deal should be featured. */
export const featuredDeal = {
  slug: "laptops",
  title: "HP Victus Gaming Laptop",
  description: "Core i5 · RTX 3050",
  detail: "8GB RAM · 512GB SSD",
  specifications: [
    "Intel Core i5-13420H",
    "NVIDIA GeForce RTX 3050",
    "8GB RAM",
    "512GB SSD",
    '15.6" Full HD 144Hz display',
    "Mica Silver",
  ],
  brand: "HP",
  model: "15-fa2013dx",
  price: "",
  image: "/images/featured/hp-victus-15.webp",
  alt: "HP Victus 15.6-inch gaming laptop in Mica Silver, open",
  inquiry: "HP Victus 15-fa2013dx — i5-13420H / RTX 3050 / 8GB / 512GB",
};

/** Supplied white artwork is used where it was attached. The remaining marks are white stand-ins; CEB_Brand_Logo_Pack.zip was not in the project. */
export type HeroBrand = {
  name: string;
  src: string;
  /** word marks stay wide; icons are balanced in a square slot */
  slot: "word" | "icon";
};

export const heroBrands: HeroBrand[] = [
  { name: "Acer", src: "/brands/white/acer.png", slot: "word" },
  { name: "Nintendo", src: "/brands/white/nintendo.png", slot: "word" },
  { name: "Amazon", src: "/brands/white/amazon.png", slot: "word" },
  { name: "HP", src: "/brands/white/hp.png", slot: "icon" },
  { name: "Apple", src: "/brands/white/apple.png", slot: "icon" },
  { name: "Roku", src: "/brands/white/roku.png", slot: "word" },
  { name: "ASUS", src: "/brands/white/asus.png", slot: "word" },
  { name: "Lenovo", src: "/brands/white/lenovo.png", slot: "word" },
  { name: "Sony", src: "/brands/white/sony.png", slot: "word" },
  { name: "Starlink", src: "/brands/white/starlink.png", slot: "word" },
  { name: "Meta", src: "/brands/white/meta.png", slot: "icon" },
  { name: "Dell", src: "/brands/white/dell.png", slot: "icon" },
  { name: "Microsoft", src: "/brands/white/microsoft.png", slot: "icon" },
  { name: "MSI", src: "/brands/white/msi.png", slot: "icon" },
  { name: "Garmin", src: "/brands/white/garmin.png", slot: "word" },
];
