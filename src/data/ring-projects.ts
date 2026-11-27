export type RingProject = {
  slug: string;
  title: string;
  image: string;
  /** Transparent cutout used for the small 3D product. Falls back to `image`. */
  poster?: string;
  alt: string;
  href: string;
};

/**
 * Placeholder artwork only. Replace `image` with the final file when it is ready.
 * A missing file keeps the poster frame and shows the project name.
 */
export const ringProjects: RingProject[] = [
  {
    slug: "aster-bloom",
    title: "Aster Bloom",
    image: "/images/ring/aster-bloom.svg",
    alt: "Placeholder artwork for Aster Bloom",
    href: "/ring-carousel/#aster-bloom",
  },
  {
    slug: "morrow-atelier",
    title: "Morrow Atelier",
    image: "/images/ring/morrow-atelier.svg",
    alt: "Placeholder artwork for Morrow Atelier",
    href: "/ring-carousel/#morrow-atelier",
  },
  {
    slug: "kairo-editions",
    title: "Kairo Editions",
    image: "/images/ring/kairo-editions.svg",
    alt: "Placeholder artwork for Kairo Editions",
    href: "/ring-carousel/#kairo-editions",
  },
  {
    slug: "solene-goods",
    title: "Solène Goods",
    image: "/images/ring/solene-goods.svg",
    alt: "Placeholder artwork for Solène Goods",
    href: "/ring-carousel/#solene-goods",
  },
  {
    slug: "verre-atelier",
    title: "Verre Atelier",
    image: "/images/ring/verre-atelier.svg",
    alt: "Placeholder artwork for Verre Atelier",
    href: "/ring-carousel/#verre-atelier",
  },
  {
    slug: "halcyon-type",
    title: "Halcyon Type",
    image: "/images/ring/halcyon-type.svg",
    alt: "Placeholder artwork for Halcyon Type",
    href: "/ring-carousel/#halcyon-type",
  },
  {
    slug: "nordhaus",
    title: "Nordhaus",
    image: "/images/ring/nordhaus.svg",
    alt: "Placeholder artwork for Nordhaus",
    href: "/ring-carousel/#nordhaus",
  },
  {
    slug: "ostara-goods",
    title: "Ostara Goods",
    image: "/images/ring/ostara-goods.svg",
    alt: "Placeholder artwork for Ostara Goods",
    href: "/ring-carousel/#ostara-goods",
  },
  {
    slug: "fathom-press",
    title: "Fathom Press",
    image: "/images/ring/fathom-press.svg",
    alt: "Placeholder artwork for Fathom Press",
    href: "/ring-carousel/#fathom-press",
  },
  {
    slug: "meridian-cellars",
    title: "Meridian Cellars",
    image: "/images/ring/meridian-cellars.svg",
    alt: "Placeholder artwork for Meridian Cellars",
    href: "/ring-carousel/#meridian-cellars",
  },
  {
    slug: "caldera-objects",
    title: "Caldera Objects",
    image: "/images/ring/caldera-objects.svg",
    alt: "Placeholder artwork for Caldera Objects",
    href: "/ring-carousel/#caldera-objects",
  },
];
