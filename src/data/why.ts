export type WhyIcon = "box" | "list" | "clipboard" | "people";

export type WhyCard = {
  number: string;
  category: string;
  icon: WhyIcon;
  heading: string;
  description: string;
  tags: readonly string[];
  href: string;
  cta: string;
  image: string;
  width: number;
  height: number;
  alt: string;
  position: string;
  /** Proposed wording. Not an approved quotation until ownerApproved is true. */
  ownerMessage: string;
  ownerApproved: boolean;
};

export const whyIntro = {
  kicker: "Why businesses choose CEB",
  heading: "Wholesale supply built on trust.",
  description:
    "Brand-name electronics and straightforward purchasing for retailers, resellers, and business buyers.",
};

export const ownerPortrait = {
  src: "/images/team-portrait.webp",
  width: 1200,
  height: 1200,
  /** Name and title are not verified in company data, so they stay unpublished. */
  name: "",
  title: "",
};

export const whyCards: readonly WhyCard[] = [
  {
    number: "01",
    category: "Wholesale sourcing",
    icon: "box",
    heading: "The right products for your next order.",
    description: "Explore brand-name electronics and share the models and quantities your business needs.",
    tags: ["Laptops", "Gaming consoles", "Smart home", "Accessories", "Exact model details", "Bulk inquiries"],
    href: "/quote/",
    cta: "Get a quote",
    image: "/images/why/sourcing.webp",
    width: 864,
    height: 1152,
    alt: "Illustrative photo of three adults looking at a phone. Not a picture of CEB staff or customers.",
    position: "center 18%",
    ownerMessage: "Our focus is simple: understand what your business needs and help you identify the right products.",
    ownerApproved: false,
  },
  {
    number: "02",
    category: "Product selection",
    icon: "list",
    heading: "Clear details. Better buying decisions.",
    description: "Compare product configurations and build a sourcing list around your business requirements.",
    tags: ["Model numbers", "Product specifications", "Configuration matching", "Quote cart", "Quantity planning", "Product inquiries"],
    href: "/quote/",
    cta: "Get a quote",
    image: "/images/why/selection.webp",
    width: 864,
    height: 1152,
    alt: "Illustrative photo of hands typing on a laptop. Not a picture of CEB staff or customers.",
    position: "center",
    ownerMessage: "Clear product details make it easier to have a productive wholesale conversation.",
    ownerApproved: false,
  },
  {
    number: "03",
    category: "Order coordination",
    icon: "clipboard",
    heading: "Keep your next purchase organized.",
    description: "Bring your selected products, quantities, and delivery requirements together in one wholesale quote request.",
    tags: ["Multi-product requests", "Requested quantities", "Delivery details", "Quotation review", "Order inquiries", "Clear communication"],
    href: "/quote/",
    cta: "Get a quote",
    image: "/images/why/coordination.webp",
    width: 864,
    height: 1152,
    alt: "Illustrative photo of a person in a warehouse safety vest. Not a picture of CEB staff or a CEB facility.",
    position: "center 12%",
    ownerMessage: "A well-prepared request helps us review the details that matter to your order.",
    ownerApproved: false,
  },
  {
    number: "04",
    category: "Trade partnerships",
    icon: "people",
    heading: "Build a lasting supply relationship.",
    description: "Talk with our team about repeat purchases, product requirements, and your changing inventory needs.",
    tags: ["Retailers", "Resellers", "Business buyers", "Repeat inquiries", "Supplier relationships", "Ongoing communication"],
    href: "/quote/",
    cta: "Get a quote",
    image: "/images/why/partnership-window.webp",
    width: 864,
    height: 1152,
    alt: "Illustrative photo of two adults talking beside a window. Not a picture of CEB staff or customers.",
    position: "center 30%",
    ownerMessage: "We value relationships built through honest communication and continued collaboration.",
    ownerApproved: false,
  },
];
