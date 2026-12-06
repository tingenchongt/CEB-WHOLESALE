/** Opens WhatsApp with a prefilled message. The visitor still has to press send. */
const whatsappPhone = "13028982408";
const whatsappMessage = "Hi CEB Wholesale, I'm interested in wholesale pricing. I found you on your website, cebwholesaleinc.com.";

export const company = {
  name: "CEB Wholesale Inc",
  phoneDisplay: "718-666-6499",
  phoneTel: "+17186666499",
  emails: ["cebwholesaleinc@gmail.com", "yuanzhao@cebwholesale.com"] as const,
  addressLines: ["574 Cherry Lane", "Floral Park, NY 11001"] as const,
  hours: "Monday–Friday, 9:00 AM–5:00 PM Eastern Time",
  whatsappPhone,
  whatsappMessage,
  whatsappHref: `https://api.whatsapp.com/send/?phone=${whatsappPhone}&text=${encodeURIComponent(whatsappMessage)}&type=phone_number&app_absent=0`,
  whatsappDisplay: "+1 (302) 898-2408",
};

export const nav = [
  { href: "/", label: "Home" },
  { href: "/about/", label: "About" },
  { href: "/products/", label: "Products" },
  { href: "/brands/", label: "Brands" },
  { href: "/contact/", label: "Contact" },
] as const;

export type Product = {
  slug: string;
  name: string;
  model: string;
  category: string;
  tag: string;
  image: string;
  alt: string;
  brands: string[];
  summary: string;
  details: string;
  /** Units on hand from the inventory feed. Omit when stock is not connected; 0 means out of stock. */
  quantity?: number | null;
  sku?: string;
  /** Minimum order quantity, when the catalog publishes one. */
  moq?: number | null;
  /** Published wholesale unit price in USD. Omit when the line is quote-only. */
  price?: number | null;
  condition?: string;
};

export const products: Product[] = [
  {
    slug: "laptops",
    name: "Laptops",
    model: "Multiple configurations",
    category: "Laptops",
    tag: "High volume",
    image: "/images/laptop.jpg",
    alt: "Silver laptop on a light studio background",
    brands: ["HP", "ASUS", "Lenovo", "Dell"],
    summary: "Brand-name laptops for retail and resale. HP, ASUS, Lenovo, and Dell.",
    details: "Ask about HP, ASUS, Lenovo, and Dell configurations. Availability and price are confirmed in the quote reply.",
  },
  {
    slug: "echo-dot",
    name: "Amazon Echo Dot",
    model: "Echo Dot",
    category: "Smart speakers",
    tag: "Smart speaker",
    image: "/images/featured/echo-dot.webp",
    alt: "Black spherical Echo Dot with a blue light ring",
    brands: ["Amazon"],
    summary: "Compact voice-enabled Echo Dot smart speakers for a wholesale quote.",
    details: "Amazon Echo Dot smart speakers. Ask for the quantity you need. Availability is confirmed in the reply.",
  },
  {
    slug: "echo-pop",
    name: "Amazon Echo Pop",
    model: "Echo Pop",
    category: "Smart speakers",
    tag: "Smart speaker",
    image: "/images/echo-pop.jpg",
    alt: "Half-sphere smart speaker on a light studio background",
    brands: ["Amazon"],
    summary: "Compact half-sphere Echo Pop smart speaker.",
    details: "Amazon Echo Pop. Include the quantity in your quote request.",
  },
  {
    slug: "echo-show-5",
    name: "Echo Show 5",
    model: "Echo Show 5",
    category: "Smart speakers",
    tag: "Smart display",
    image: "/images/echo-show.jpg",
    alt: "Small smart display on a light studio background",
    brands: ["Amazon"],
    summary: "Echo Show 5 smart display with a 5.5-inch screen.",
    details: "Amazon Echo Show 5. Ask about current availability when you request a quote.",
  },
  {
    slug: "playstation",
    name: "PlayStation 5",
    model: "PS5",
    category: "Gaming",
    tag: "Console",
    image: "/images/featured/ps5.webp",
    alt: "PlayStation 5 console, controller, and retail box",
    brands: ["Sony"],
    summary: "Sony PlayStation 5 console for a wholesale quote.",
    details: "Sony PS5. Include the model and quantity in your quote. This listing is not a claim of a relationship with Sony.",
  },
  {
    slug: "xbox",
    name: "Xbox Series X/S",
    model: "Series X/S",
    category: "Gaming",
    tag: "Console",
    image: "/images/featured/xbox-series-x.webp",
    alt: "Black Xbox Series X console and matching controller",
    brands: ["Microsoft"],
    summary: "Microsoft Xbox Series X and Series S.",
    details: "Microsoft Xbox Series X and Series S. Listing Xbox is not a claim of a relationship with Microsoft.",
  },
  {
    slug: "nintendo-switch",
    name: "Nintendo Switch",
    model: "Switch",
    category: "Gaming",
    tag: "Console",
    image: "/images/switch.jpg",
    alt: "Handheld game console with blue and red controllers",
    brands: ["Nintendo"],
    summary: "Nintendo Switch systems, including Standard, OLED, and Lite.",
    details: "Ask about Standard, OLED, and Lite. Availability of a specific model is confirmed in the reply.",
  },
  {
    slug: "meta-quest",
    name: "Meta Quest",
    model: "Quest",
    category: "Virtual reality",
    tag: "Headset",
    image: "/images/quest.jpg",
    alt: "White virtual reality headset on a light studio background",
    brands: ["Meta"],
    summary: "Meta Quest standalone virtual reality headsets.",
    details: "Ask about the Quest model you need. Availability is confirmed in the quote reply.",
  },
  {
    slug: "fire-tv-stick",
    name: "Fire TV Stick",
    model: "Fire TV Stick",
    category: "Streaming",
    tag: "Streamer",
    image: "/images/featured/fire-tv-stick-4k.webp",
    alt: "Fire TV Stick 4K with its remote and retail box",
    brands: ["Amazon"],
    summary: "Amazon Fire TV Stick streaming player.",
    details: "Ask about the Fire TV Stick model you need. Availability and price are confirmed in the quote reply.",
  },
  {
    slug: "roku-streaming-stick",
    name: "Roku Streaming Stick",
    model: "Streaming Stick",
    category: "Streaming",
    tag: "Streamer",
    image: "/images/featured/roku-streaming-stick.webp",
    alt: "Roku Streaming Stick HD with its remote and retail box",
    brands: ["Roku"],
    summary: "Roku Streaming Stick media player.",
    details: "Ask about the Roku Streaming Stick model you need. Availability and price are confirmed in the quote reply. Listing Roku is not a claim of a relationship with Roku.",
  },
];

export const categories = [...new Set(products.map((product) => product.category))];
export const brands = [...new Set(products.flatMap((product) => product.brands))].sort();

export const brandMarks: Record<string, { color: string; glyph: string }> = {
  Amazon: { color: "#232f3e", glyph: "a" },
  ASUS: { color: "#00539b", glyph: "A" },
  Brother: { color: "#1f4e9b", glyph: "B" },
  Canon: { color: "#cc0000", glyph: "C" },
  Dell: { color: "#0076ce", glyph: "D" },
  Epson: { color: "#003399", glyph: "E" },
  HP: { color: "#0096d6", glyph: "hp" },
  Lenovo: { color: "#e2231a", glyph: "L" },
  Meta: { color: "#0668e1", glyph: "∞" },
  Microsoft: { color: "#111111", glyph: "⊞" },
  Nintendo: { color: "#e60012", glyph: "N" },
  Roku: { color: "#6c2bd9", glyph: "R" },
  Sony: { color: "#000000", glyph: "S" },
};
