export type FeaturedFit = "wide" | "round" | "display" | "tall";

export type FeaturedProduct = {
  slug: string;
  title: string;
  description: string;
  image: string;
  width: number;
  height: number;
  alt: string;
  fit: FeaturedFit;
};

/** First item is the card in the center. Reorder this list to change the lineup or the default. */
export const featuredProducts: FeaturedProduct[] = [
  {
    slug: "laptops",
    title: "Laptops",
    description: "HP, ASUS, Lenovo, and Dell laptops for retail and resale.",
    image: "/images/featured/asus-tuf-laptop.webp",
    width: 720,
    height: 900,
    alt: "Black ASUS TUF laptop open, with a red keyboard",
    fit: "wide",
  },
  {
    slug: "echo-dot",
    title: "Amazon Echo Dot",
    description: "Compact voice-enabled smart speaker.",
    image: "/images/featured/echo-dot.webp",
    width: 720,
    height: 900,
    alt: "Black spherical Echo Dot with a blue light ring",
    fit: "round",
  },
  {
    slug: "echo-show-5",
    title: "Echo Show 5",
    description: "Smart display with a 5.5-inch screen.",
    image: "/images/featured/echo-show-5.webp",
    width: 720,
    height: 900,
    alt: "Black Echo Show 5 on a white background, screen showing 10:10",
    fit: "display",
  },
  {
    slug: "playstation",
    title: "PlayStation 5",
    description: "Sony PlayStation 5 console.",
    image: "/images/ps5.jpg",
    width: 1024,
    height: 1024,
    alt: "White PlayStation 5 console standing on a light background",
    fit: "tall",
  },
];
