import { company } from "./site.ts";

export type HomepageTestimonial = {
  id: string;
  quote: string;
  /** Short supporting paragraph under the quotation. */
  detail?: string;
  displayName: string;
  role: string;
  portrait: "1" | "2" | "3";
  origin: "ai_sample" | "customer";
  approvedForPublication: boolean;
};

/** No verified rating, review count, or review source is on file. */
export const verifiedRating: {
  score: number;
  reviewCount: number;
  source: string;
} | null = null;

export type InsightGuide = {
  id: string;
  number: string;
  eyebrow: string;
  title: string;
  summary: string;
  paragraphs: readonly string[];
  approvedForPublication: boolean;
};

export type FaqItem = {
  id: string;
  question: string;
  answer: string;
  open?: boolean;
};

/** Fictional samples. Flipping approvedForPublication does not make these publishable. */
export const sampleTestimonials: readonly HomepageTestimonial[] = [
  {
    id: "sample-retail",
    quote: "Clear communication made it easy to organize our product requirements and prepare a bulk inquiry.",
    detail: "We could line up the model numbers and quantities before sending one wholesale request.",
    displayName: "Johnny Moris",
    role: "Retail buyer",
    portrait: "1",
    origin: "ai_sample",
    approvedForPublication: false,
  },
  {
    id: "sample-procurement",
    quote: "Being able to collect several products in one quote request simplified our purchasing process.",
    detail: "The quote list kept each product and quantity together while we prepared the inquiry.",
    displayName: "Daniel Okonkwo",
    role: "Procurement manager",
    portrait: "2",
    origin: "ai_sample",
    approvedForPublication: false,
  },
  {
    id: "sample-reseller",
    quote: "The detailed model information helped us explain exactly which configurations our business needed.",
    detail: "Specification details made it easier to match each configuration to the products we wanted to source.",
    displayName: "Sofia Alvarez",
    role: "Reseller",
    portrait: "3",
    origin: "ai_sample",
    approvedForPublication: false,
  },
];

/** Real customer quotes. Add one only after the customer approved the exact wording. */
export const customerTestimonials: readonly HomepageTestimonial[] = [];

export const insightGuides: readonly InsightGuide[] = [
  {
    id: "bulk-checks",
    number: "01 /",
    eyebrow: "Buying guide",
    title: "What to Check Before Buying Electronics in Bulk",
    summary: "Start with the exact model, condition, included accessories, and the terms of your quotation.",
    paragraphs: [
      "Match the manufacturer model and UPC, then compare the configuration and pack quantity. Similar names can describe different products.",
      "Confirm condition, included accessories, requested units, and delivery destination. Ask your supplier to clarify any missing information before agreeing to a purchase.",
      "Review the final written quote, including pricing, freight arrangements, and any stated terms. A product inquiry alone is not an order confirmation.",
    ],
    approvedForPublication: false,
  },
  {
    id: "compare-laptops",
    number: "02 /",
    eyebrow: "Product research",
    title: "How to Compare Laptop Models for Your Business",
    summary: "Look beyond the product family and compare the configuration your customers actually need.",
    paragraphs: [
      "Record the complete model number. Compare processor, memory, storage, graphics, display, and operating system separately rather than assuming two laptops are equivalent.",
      "Check whether memory or storage specifications describe the supplied configuration or an optional upgrade. Confirm touchscreen support, keyboard layout, and included power accessories where relevant.",
      "Keep different capacities and configurations as separate items in your sourcing list. That makes the supplier's response easier to evaluate.",
    ],
    approvedForPublication: false,
  },
  {
    id: "prepare-quote",
    number: "03 /",
    eyebrow: "Wholesale planning",
    title: "Preparing Your Next Wholesale Quote Request",
    summary: "A clear product list helps your supplier understand the details that matter to your business.",
    paragraphs: [
      "List each product with its model or UPC and your requested quantity. Include the delivery country and any timing requirements you would like the supplier to review.",
      "Use the quote cart to combine multiple products in one request. Check the quantities before submitting and keep the request reference for follow-up.",
      "Compare the supplier's offered quantities and terms with your original request. Ask about anything still awaiting confirmation before moving forward.",
    ],
    approvedForPublication: false,
  },
];

export const homepageFaqs: readonly FaqItem[] = [
  {
    id: "supply",
    question: "What does CEB Wholesale Inc. supply?",
    answer: "We focus on brand-name consumer electronics for wholesale buyers. Browse our catalog for listed laptops, gaming products, smart home devices, accessories, and other available categories.",
    open: true,
  },
  {
    id: "who",
    question: "Who can request a wholesale quote?",
    answer: "Retailers, resellers, and business buyers can submit their product requirements through our Get a Quote page.",
  },
  {
    id: "pricing",
    question: "How do I request pricing?",
    answer: "Add products and requested quantities to your quote cart, then submit your contact and delivery details. Our team will review your request and respond with pricing and availability.",
  },
  {
    id: "hidden-prices",
    question: "Why aren't prices displayed in the catalog?",
    answer: "Pricing is provided through a quotation so our team can confirm the selected products, quantities, and current availability.",
  },
  {
    id: "condition",
    question: "Are your products new?",
    answer: "Our sourcing focus is new, authentic brand-name electronics. Confirm the condition and included items in your quotation before proceeding.",
  },
  {
    id: "minimum",
    question: "Is there a minimum order quantity?",
    answer: "Contact our team with the products and quantities you need so we can confirm any applicable order requirements.",
  },
  {
    id: "several",
    question: "Can I request several products together?",
    answer: "Yes. Add multiple products to your quote cart, enter the quantity for each, and submit them together in one request.",
  },
  {
    id: "international",
    question: "Can you assist with international inquiries?",
    answer: "Include your delivery country and destination in your request. Our team will confirm whether we can support the shipment and discuss the applicable arrangements.",
  },
  {
    id: "existing",
    question: "How do I ask about an existing order or partnership?",
    answer: "Use our Contact page and select the relevant inquiry topic, or reach us on WhatsApp.",
  },
];

export function allowSampleContent(): boolean {
  return import.meta.env.DEV || process.env.CEB_SHOW_SAMPLE_TESTIMONIALS === "1";
}

export function visibleTestimonials(entries: readonly HomepageTestimonial[], allowSamples: boolean): HomepageTestimonial[] {
  return entries.filter((entry) => {
    if (!entry.quote.trim() || !entry.displayName.trim()) return false;
    if (entry.origin === "customer" && entry.approvedForPublication) return true;
    return allowSamples && entry.origin === "ai_sample";
  });
}

export function visibleInsights(entries: readonly InsightGuide[], allowSamples: boolean): InsightGuide[] {
  return entries.filter((entry) => entry.approvedForPublication || allowSamples);
}

export const whatsappHref = company.whatsappHref;
