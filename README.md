# CEB Wholesale Inc.

Public website for CEB Wholesale Inc. Pages use Astro, the shared header and footer, and the routes already in `src/pages`.

For the StockFlow and website workflow, see [docs/stockflow-website-workflow.md](docs/stockflow-website-workflow.md). Until that highlight flow is live, daily Cards_InStock updates still follow the [inventory and listing archive workflow](docs/inventory-workflow.md).

```sh
npm run dev
npm run build
npm run preview
```

## Approved testimonials

The About page can show customer quotes after Why Choose Us. Quotes live in `src/data/testimonials.ts`. The list starts empty on purpose.

Do not add a quote until that customer has approved the exact wording, their name, and their company for publication. Do not invent reviews, ratings, company names, or results.

Each entry needs:

- `quote` — the approved words
- `name` — the customer's name
- `company` — the customer's company
- `designation` — optional approved role or title

```ts
export const testimonials = [
  {
    quote: "Approved quote text.",
    name: "Customer name",
    company: "Company name",
    designation: "Buyer",
  },
];
```

`npm run dev` shows three labeled placeholder cards while the list is empty, so the layout can be reviewed. Those cards are not customer reviews.

`npm run build` omits the testimonials section entirely while the list is empty. After at least one approved quote is added, the section is included in the production build.
