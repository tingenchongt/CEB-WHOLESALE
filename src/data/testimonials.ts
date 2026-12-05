/** An approved customer statement. Add one only after the customer has approved the exact wording. */
export type Testimonial = {
  quote: string;
  name: string;
  company: string;
  /** Optional approved role or title. Omit when it was not approved for publication. */
  designation?: string;
};

/**
 * Approved About page quotes. Leave this empty until a real quote is approved.
 * Development shows labeled placeholders. A production build hides the section while this list is empty.
 */
export const testimonials: Testimonial[] = [];
