export type FeaturedFit = "wide" | "round" | "display" | "tall";

export type FeaturedProduct = {
  slug: string;
  title: string;
  /** Short name for the oversized stage heading, when the full title is long. */
  displayName?: string;
  /** Brand line shown beside the product description. */
  brand: string;
  description: string;
  image: string;
  width: number;
  height: number;
  alt: string;
  fit: FeaturedFit;
  /** Apparent size on the cloud stage. 1 keeps the shared frame. */
  visualScale: number;
  /** Visible product bounds inside the photo, as fractions of the image. */
  content: { x: number; y: number; w: number; h: number };
};

/** First item is the card in the center. Reorder this list to change the lineup or the default. */
export const featuredProducts: FeaturedProduct[] = [
  {
    slug: "laptops",
    title: "Laptops",
    brand: "HP, ASUS, Lenovo, Dell",
    description: "Brand-name laptops in multiple configurations for retail and resale.",
    visualScale: 1.06,
    image: "/images/featured/transparent/laptops.png",
    width: 618,
    height: 413,
    alt: "Black ASUS TUF laptop open, with a red keyboard",
    fit: "wide",
    content: { x: 0.032, y: 0.048, w: 0.935, h: 0.903 },
  },
  {
    slug: "echo-dot",
    title: "Amazon Echo Dot",
    displayName: "Echo Dot",
    brand: "Amazon",
    description: "Compact Alexa-enabled smart speakers for your product selection.",
    visualScale: 1.28,
    image: "/images/featured/transparent/echo-dot.png",
    width: 738,
    height: 712,
    alt: "Black spherical Echo Dot with a blue light ring",
    fit: "round",
    content: { x: 0.033, y: 0.034, w: 0.935, h: 0.933 },
  },
  {
    slug: "echo-show-5",
    title: "Echo Show 5",
    brand: "Amazon",
    description: "A 5.5-inch smart display with Alexa.",
    visualScale: 1.08,
    image: "/images/featured/transparent/echo-show-5.png",
    width: 582,
    height: 397,
    alt: "Black Echo Show 5 smart display with the screen showing 10:10",
    fit: "display",
    content: { x: 0.033, y: 0.048, w: 0.935, h: 0.904 },
  },
  {
    slug: "playstation",
    title: "PlayStation 5",
    brand: "Sony",
    description: "Sony gaming consoles for retail and resale.",
    visualScale: 1.06,
    image: "/images/featured/transparent/playstation.png",
    width: 1233,
    height: 566,
    alt: "White PlayStation 5 console, controller, and retail box",
    fit: "wide",
    content: { x: 0.033, y: 0.067, w: 0.934, h: 0.866 },
  },
  {
    slug: "xbox",
    title: "Xbox Series X/S",
    displayName: "Xbox Series",
    brand: "Microsoft",
    description: "Microsoft Xbox Series X and Series S consoles for retail and resale.",
    visualScale: 1.12,
    image: "/images/featured/transparent/xbox.png",
    width: 615,
    height: 861,
    alt: "Black Xbox Series X console and matching controller",
    fit: "tall",
    content: { x: 0.046, y: 0.033, w: 0.909, h: 0.935 },
  },
  {
    slug: "fire-tv-stick",
    title: "Fire TV Stick",
    brand: "Amazon",
    description: "Amazon Fire TV Stick streaming players for retail and resale.",
    visualScale: 1.08,
    image: "/images/featured/transparent/fire-tv-stick.png",
    width: 716,
    height: 782,
    alt: "Fire TV Stick 4K with its remote and retail box",
    fit: "display",
    content: { x: 0.036, y: 0.033, w: 0.927, h: 0.934 },
  },
  {
    slug: "roku-streaming-stick",
    title: "Roku Streaming Stick",
    displayName: "Roku Stick",
    brand: "Roku",
    description: "Roku Streaming Stick media players for retail and resale.",
    visualScale: 1.08,
    image: "/images/featured/transparent/roku-streaming-stick.png",
    width: 676,
    height: 858,
    alt: "Roku Streaming Stick HD with its remote and retail box",
    fit: "display",
    content: { x: 0.041, y: 0.033, w: 0.917, h: 0.935 },
  },
];
