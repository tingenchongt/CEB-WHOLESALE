function quote(topic: string) {
  return `/quote/?inquiry=${encodeURIComponent(topic)}`;
}

export const whyIntro = {
  kicker: "Why businesses choose CEB",
  heading: "Wholesale supply built on trust.",
  description:
    "Brand-name electronics and straightforward purchasing for retailers, resellers, and business buyers.",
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
    image: "/images/why/verification.webp",
    width: 864,
    height: 1152,
    alt: "Wholesale office lobby with business documents and a view into a stocked warehouse",
    position: "center",
  },
  {
    number: "02",
    category: "Authentic merchandise",
    heading: "Recognizable brands for your shelves.",
    description:
      "Source genuine electronics from brands including HP, Dell, ASUS, Sony, Microsoft, Amazon, Nintendo, and Meta.",
    link: "Explore brands",
    href: "/brands/",
    image: "/images/why/merchandise.webp",
    width: 864,
    height: 1152,
    alt: "Laptop, game controller, smart speaker, headset, and streaming remote on a table",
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
    image: "/images/why/quote.webp",
    width: 864,
    height: 1152,
    alt: "Laptop with a pricing sheet beside stacked product boxes",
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
    image: "/images/why/fulfillment.webp",
    width: 864,
    height: 1152,
    alt: "Sealed cartons on a pallet at an open warehouse loading door",
    position: "center",
  },
  {
    number: "05",
    category: "Trade partnerships",
    heading: "Build a lasting supply relationship.",
    description:
      "Work with a responsive wholesale team for repeat purchases, product inquiries, and your changing inventory needs.",
    link: "Book a call",
    href: "/contact/?inquiry=booking",
    image: "/images/why/partnership.webp",
    srcset: "/images/why/partnership-720.webp 720w, /images/why/partnership.webp 1400w",
    sizes: "(max-width: 799px) 92vw, 46vw",
    width: 1400,
    height: 933,
    alt: "People meeting around laptops in a modest office",
    position: "40% center",
    credit: "Photo: Robert Scoble, CC BY 2.0",
    creditHref: "https://commons.wikimedia.org/wiki/File:Staff_meeting.jpg",
  },
  {
    number: "06",
    category: "Clear communication",
    heading: "Understand every step of your order.",
    description:
      "Review pricing, payment terms, and fulfillment details before confirming your purchase. Our team stays available for questions throughout the process.",
    link: "Contact our team",
    href: "/contact/?inquiry=communication",
    image: "/images/why/communication.webp",
    width: 864,
    height: 1152,
    alt: "A video call on a laptop beside a sealed shipping carton",
    position: "center",
  },
] as const;
