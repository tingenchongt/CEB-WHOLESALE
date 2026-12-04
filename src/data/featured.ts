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
  /** Visible product bounds inside the photo, as fractions of the image. */
  content: { x: number; y: number; w: number; h: number };
};

/** First item is the card in the center. Reorder this list to change the lineup or the default. */
export const featuredProducts: FeaturedProduct[] = [
  {
    slug: "laptops",
    title: "Laptops",
    description: "Brand-name laptops in multiple configurations for retail and resale.",
    image: "/images/featured/asus-tuf-laptop.webp",
    width: 720,
    height: 900,
    alt: "Black ASUS TUF laptop open, with a red keyboard",
    fit: "wide",
    content: { x: 0.094, y: 0.293, w: 0.807, h: 0.414 },
  },
  {
    slug: "echo-dot",
    title: "Amazon Echo Dot",
    description: "Compact Alexa-enabled smart speakers for your product selection.",
    image: "/images/featured/echo-dot.webp",
    width: 1440,
    height: 1800,
    alt: "Black spherical Echo Dot with a blue light ring",
    fit: "round",
    content: { x: 0.069, y: 0.168, w: 0.861, h: 0.663 },
  },
  {
    slug: "echo-show-5",
    title: "Echo Show 5",
    description: "A 5.5-inch smart display with Alexa.",
    image: "/images/featured/echo-show-5.webp",
    width: 720,
    height: 900,
    alt: "Black Echo Show 5 on a white background, screen showing 10:10",
    fit: "display",
    content: { x: 0.097, y: 0.293, w: 0.806, h: 0.411 },
  },
  {
    slug: "playstation",
    title: "PlayStation 5",
    description: "Sony gaming consoles for retail and resale.",
    image: "/images/featured/ps5.webp",
    width: 1440,
    height: 1800,
    alt: "PlayStation 5 console, controller, and retail box",
    fit: "tall",
    content: { x: 0.069, y: 0.344, w: 0.861, h: 0.311 },
  },
  {
    slug: "xbox",
    title: "Xbox Series X/S",
    description: "Microsoft Xbox Series X and Series S consoles for retail and resale.",
    image: "/images/featured/xbox-series-x.webp",
    width: 1440,
    height: 1800,
    alt: "Black Xbox Series X console and matching controller",
    fit: "tall",
    content: { x: 0.148, y: 0.094, w: 0.703, h: 0.811 },
  },
  {
    slug: "fire-tv-stick",
    title: "Fire TV Stick",
    description: "Amazon Fire TV Stick streaming players for retail and resale.",
    image: "/images/featured/fire-tv-stick-4k.webp",
    width: 1440,
    height: 1800,
    alt: "Fire TV Stick 4K with its remote and retail box",
    fit: "display",
    content: { x: 0.069, y: 0.133, w: 0.861, h: 0.734 },
  },
  {
    slug: "roku-streaming-stick",
    title: "Roku Streaming Stick",
    description: "Roku Streaming Stick media players for retail and resale.",
    image: "/images/featured/roku-streaming-stick.webp",
    width: 1440,
    height: 1800,
    alt: "Roku Streaming Stick HD with its remote and retail box",
    fit: "display",
    content: { x: 0.099, y: 0.094, w: 0.802, h: 0.811 },
  },
];
