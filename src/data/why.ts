function quote(topic: string) {
  return `/quote/?inquiry=${encodeURIComponent(topic)}`;
}

export const whyIntro = {
  kicker: "Why businesses choose CEB",
  heading: "Wholesale supply built on trust.",
  description:
    "Brand-name electronics and straightforward purchasing for retailers, resellers, and business buyers.",
};

export const whyInvite = {
  heading: "Let’s discuss your next order.",
  description: "Send us your product requirements and quantities to request a wholesale quote.",
  primary: {
    label: "Request a wholesale quote",
    href: quote("Request a wholesale quote for the next order, including products and quantities."),
  },
  secondary: {
    label: "Book a call",
    href: "/contact/?inquiry=booking",
  },
};

export const whyCards = [
  {
    number: "01",
    category: "Business verification",
    heading: "Know your wholesale partner.",
    description:
      "CEB Wholesale Inc is a registered U.S. wholesale company. Business documentation and trade references are available on request.",
    link: "About CEB",
    href: "/about/",
    image: "/images/hero-warehouse.webp",
    width: 1942,
    height: 809,
    alt: "CEB Wholesale Inc warehouse and company sign",
    position: "72% center",
  },
  {
    number: "02",
    category: "Authentic merchandise",
    heading: "Recognizable brands for your shelves.",
    description:
      "Source genuine electronics from brands including HP, Dell, ASUS, Sony, Microsoft, Amazon, Nintendo, and Meta.",
    link: "Explore brands",
    href: "/brands/",
    image: "/images/hero-electronics.jpg",
    width: 1280,
    height: 720,
    alt: "Laptop, smart speaker, PlayStation 5, and printer",
    position: "center",
  },
  {
    number: "03",
    category: "Wholesale quotes",
    heading: "Pricing shaped around your order.",
    description:
      "Request a quote based on your selected products, specifications, and quantities. Discuss volume pricing with our team.",
    link: "Request a quote",
    href: quote("Wholesale quote for selected products, specifications, and quantities."),
    image: "/images/laptop.jpg",
    width: 1024,
    height: 1024,
    alt: "Silver laptop on a light studio background",
    position: "center",
  },
  {
    number: "04",
    category: "Stock and fulfillment",
    heading: "Plan your purchase with clear details.",
    description:
      "Confirm product availability and expected dispatch timelines with our team before placing your order.",
    link: "Discuss your order",
    href: "/contact/?inquiry=order",
    image: "/images/hero-warehouse.webp",
    width: 1942,
    height: 809,
    alt: "Loading doors at the CEB Wholesale Inc warehouse",
    position: "46% 68%",
  },
  {
    number: "05",
    category: "Trade partnerships",
    heading: "Build a lasting supply relationship.",
    description:
      "Work with a responsive wholesale team for repeat purchases, product inquiries, and your changing inventory needs.",
    link: "Book a call",
    href: "/contact/?inquiry=booking",
    image: "/images/team-portrait.webp",
    width: 1400,
    height: 1400,
    alt: "Portrait of a CEB Wholesale team member",
    position: "center 20%",
  },
  {
    number: "06",
    category: "Clear communication",
    heading: "Understand every step of your order.",
    description:
      "Review pricing, payment terms, and fulfillment details before confirming your purchase. Our team stays available for questions throughout the process.",
    link: "Contact our team",
    href: "/contact/?inquiry=communication",
    image: "/images/printer.jpg",
    width: 1024,
    height: 1024,
    alt: "White all-in-one printer on a light studio background",
    position: "center",
  },
] as const;
