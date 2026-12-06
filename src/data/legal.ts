export type Inline = string | { href: string; label: string; external?: boolean };
export type LegalSection = { id: string; heading: string; paragraphs: Inline[][] };
export type LegalDocument = {
  path: string;
  title: string;
  eyebrow: string;
  draftNote: string;
  sections: LegalSection[];
};

const privacyEmail = { href: "mailto:cebwholesaleinc@gmail.com", label: "cebwholesaleinc@gmail.com" };
const contactPage = { href: "/contact/", label: "Contact page" };
const privacyPage = { href: "/privacy-policy/", label: "Privacy Policy" };
const termsPage = { href: "/terms-of-use/", label: "Terms of Use" };

export const privacyPolicy: LegalDocument = {
  path: "/privacy-policy/",
  title: "Privacy Policy",
  eyebrow: "CEB Wholesale Inc. / Legal",
  draftNote: "Review draft. Confirm the deployed site's data practices and approve this text before publication. Set an effective date when published.",
  sections: [
    {
      id: "section-1",
      heading: "1. About this policy",
      paragraphs: [[`CEB WHOLESALE INC. ("CEB," "we," "us," or "our") uses this website to share business information, receive messages, and manage wholesale quotation requests. This Privacy Policy explains how we handle personal information in those activities. It does not replace a separate agreement that expressly addresses information exchanged in a business transaction.`]],
    },
    {
      id: "section-2",
      heading: "2. Information you provide",
      paragraphs: [["When you contact us or request a quote, we collect the information you submit. This may include your name, company name, email address, optional phone or WhatsApp number, delivery country, optional city or postal code, selected products and requested quantities, inquiry topic, order reference, and message. We also keep related correspondence and quotation records needed to respond to your request. Please do not submit passwords, payment-card details, government identification numbers, or other sensitive information through general contact or quote forms."]],
    },
    {
      id: "section-3",
      heading: "3. Website operation and quote-cart storage",
      paragraphs: [["Our website and hosting services may process technical information needed to serve pages, diagnose errors, and protect the service, such as IP address, browser information, request time, and security logs. The quote-cart feature stores selected product identifiers and requested quantities in your browser so your selection can remain available across visits. It is not an order or payment record. Deleting site storage can remove that selection. Restricted administrator functions use authentication and session information to control access."]],
    },
    {
      id: "section-4",
      heading: "4. How we use information",
      paragraphs: [["We use information to respond to messages, prepare and send quotations, discuss product requirements and delivery arrangements, maintain business correspondence, support existing orders, operate and secure the website, and meet applicable legal obligations. A quotation response can include the products, offered quantities, and prices prepared for your request. We do not use the website for analytics tracking, advertising tracking, or marketing email campaigns. Replies about your inquiry are service-related communications."]],
    },
    {
      id: "section-5",
      heading: "5. Who receives information",
      paragraphs: [["Information may be accessed by authorized CEB personnel who handle inquiries or administer the website. Providers supporting website hosting, database storage, authentication, email delivery, document generation, and security may process information for those functions. The providers actually used depend on the deployed website configuration. We may also disclose information when required by applicable law, in response to lawful requests, or as reasonably necessary to protect rights and address fraud or security incidents. If a business transfer involves personal information, we will handle that transfer subject to applicable law and any required notice. We do not sell personal information or share it for targeted advertising."]],
    },
    {
      id: "section-6",
      heading: "6. WhatsApp and external services",
      paragraphs: [["If you choose a WhatsApp link, you leave our website and open a service operated by a third party. A prefilled message is provided for your convenience; opening the link does not send the message automatically. WhatsApp and other external services handle information under their own policies. Avoid including sensitive information in a message unless it is necessary and appropriate for the channel."]],
    },
    {
      id: "section-7",
      heading: "7. Cookies and your browser choices",
      paragraphs: [["Functional cookies or similar storage may support site features, authentication, and security. Our quote cart uses browser storage to remember your selected product identifiers and quantities. We do not use analytics or advertising trackers. You can manage cookies and site storage in your browser. Blocking or clearing functional storage may affect sign-in or remove your saved cart. These browser controls do not delete a quotation request already submitted to CEB."]],
    },
    {
      id: "section-8",
      heading: "8. Retention",
      paragraphs: [["We retain inquiry, quote, correspondence, and operational records for as long as reasonably needed to handle the request, maintain relevant business records, resolve disputes, and meet applicable obligations. Retention can differ by record type, transaction status, and legal requirements. Browser-stored cart information remains until it is cleared by the site or your browser. You may contact us to ask about or request deletion of information associated with your inquiry; some records may need to be retained for legitimate or legally required purposes."]],
    },
    {
      id: "section-9",
      heading: "9. Security",
      paragraphs: [["We use safeguards intended to protect information and limit access to authorized users. No website, storage system, or transmission method can be guaranteed completely secure. Please contact us if you believe information associated with this website has been accessed or used improperly."]],
    },
    {
      id: "section-10",
      heading: "10. Your requests and applicable rights",
      paragraphs: [["Contact us to request access to, correction of, or deletion of personal information you have provided. Depending on your location and applicable law, you may have additional rights relating to your personal information. We may ask for proportionate information to verify a request and protect against unauthorized disclosure. We will respond as required by applicable law. We will not discriminate against you for exercising rights that apply to you. Please do not send sensitive identification documents unless we request an appropriate verification method."]],
    },
    {
      id: "section-11",
      heading: "11. International inquiries",
      paragraphs: [["CEB operates in the United States. If you contact us from another country, your information may be processed in the United States and in locations where our supporting service providers operate. Privacy protections can differ by country. We address any applicable requirements for international transfers when they apply; merely using the website does not waive rights you may have."]],
    },
    {
      id: "section-12",
      heading: "12. Business audience",
      paragraphs: [["The website is intended for business users and is not directed to children under 13. If you believe a child has provided personal information through our website, please contact us so we can review and address the matter."]],
    },
    {
      id: "section-13",
      heading: "13. Changes to this policy",
      paragraphs: [["We may revise this policy to reflect changes in our website, practices, or applicable requirements. The revised policy will carry an updated date. We will provide additional notice or seek consent where required for a material change. A policy update does not itself authorize a new use of previously collected information."]],
    },
    {
      id: "section-14",
      heading: "14. Contact",
      paragraphs: [[
        "For privacy questions or requests, contact CEB WHOLESALE INC. at ",
        privacyEmail,
        `. Include "Privacy request" in the subject and your inquiry reference if available. You may also use our `,
        contactPage,
        ". Do not include sensitive information that is not needed to explain your request. See the ",
        termsPage,
        ".",
      ]],
    },
  ],
};

export const termsOfUse: LegalDocument = {
  path: "/terms-of-use/",
  title: "Terms of Use",
  eyebrow: "CEB Wholesale Inc. / Legal",
  draftNote: "Review draft. Confirm these terms against the actual quotation and sale process and approve this text before publication. Set an effective date when published.",
  sections: [
    {
      id: "section-1",
      heading: "1. About these terms",
      paragraphs: [["These Terms of Use govern access to the CEB WHOLESALE INC. website and its catalog, quote-cart, inquiry, and document-download features. Please read these terms before using the website. They describe website use; they are not a substitute for the written terms of a particular sale. Any agreed transaction-specific terms control that transaction to the extent of a conflict."]],
    },
    {
      id: "section-2",
      heading: "2. Business use and accurate information",
      paragraphs: [["The website is intended for wholesale business inquiries. You must have the capacity and, where relevant, authority to act for the business you identify. Provide accurate contact details, product requirements, and requested quantities. Do not impersonate another person or company or submit information you are not authorized to share."]],
    },
    {
      id: "section-3",
      heading: "3. Catalog information",
      paragraphs: [["The catalog is provided to help you identify products for inquiry. Models, descriptions, images, specifications, and availability can change or contain errors. Images may be representative, especially for mixed-model listings. Confirm the exact configuration, condition, accessories, quantities, and delivery arrangements in the written quotation and transaction documents. Product listings do not guarantee stock, allocation, or availability."]],
    },
    {
      id: "section-4",
      heading: "4. Quote cart and requests",
      paragraphs: [["Adding items to a quote cart does not reserve inventory or place an order. Submitting a quotation request asks CEB to review your requirements. A request reference, confirmation screen, acknowledgment email, or unpriced request PDF confirms receipt of an inquiry only; it is not an acceptance of an order, invoice, payment request, or promise to supply. Requested quantities remain subject to confirmation."]],
    },
    {
      id: "section-5",
      heading: "5. Priced quotations and sales",
      paragraphs: [["Only a quotation issued by an authorized CEB representative provides the pricing and offered quantities for that quotation. Review its validity period and any stated shipping, tax, payment, and other terms. An issued quotation does not by itself establish a completed sale. The applicable written agreement and CEB order confirmation determine when an order is accepted. Do not send payment based only on a product page or an unpriced request PDF. We will discuss material corrections with you before an order is finalized; an obvious website error does not authorize an undisclosed change to an accepted agreement."]],
    },
    {
      id: "section-6",
      heading: "6. Shipping, returns, and warranties",
      paragraphs: [["Delivery timing, freight responsibility, taxes, cancellations, returns, and any warranty arrangements are governed by the applicable written sale terms and any rights required by law. These website terms do not create a separate shipping guarantee or return policy and do not remove non-waivable rights or any warranty expressly provided in a transaction."]],
    },
    {
      id: "section-7",
      heading: "7. Permitted use",
      paragraphs: [["Use the website lawfully and avoid interfering with its operation. Do not attempt unauthorized access to administrator pages, private prices, stock data, other customers' records, or nonpublic documents. Do not introduce malware, send abusive or fraudulent requests, bypass access controls, or overload the service through disruptive automated activity. We may restrict access reasonably necessary to address misuse or security risks."]],
    },
    {
      id: "section-8",
      heading: "8. Content and third-party brands",
      paragraphs: [["CEB branding and website materials are protected by applicable intellectual-property rights. Product and manufacturer trademarks belong to their respective owners. Their appearance identifies products and does not, by itself, imply an authorized dealership, endorsement, or affiliation. You may view website materials and retain quotation documents for your business evaluation and records. Other uses must respect the relevant rights and any permission provided by the rights holder."]],
    },
    {
      id: "section-9",
      heading: "9. Messages and submitted materials",
      paragraphs: [[
        "You retain rights you have in materials you submit. By sending information, you authorize us to use it as needed to review and respond to your inquiry or handle the related business request, as described in our ",
        privacyPage,
        ". Do not submit unlawful content or information belonging to others without authority. Nothing here gives CEB an unrestricted right to publish your confidential business message as advertising or a testimonial.",
      ]],
    },
    {
      id: "section-10",
      heading: "10. External links",
      paragraphs: [["Links to WhatsApp, manufacturer sites, or other external services are provided for convenience. Those services are independently operated and their own terms and privacy policies apply. We do not control their content or availability. Verify a destination and recipient before sharing confidential details or making a payment."]],
    },
    {
      id: "section-11",
      heading: "11. Website availability and responsibility",
      paragraphs: [["We aim to keep the website useful and available, but access may be interrupted for maintenance, technical problems, or security reasons. Website content is general product and business information, not a guarantee of uninterrupted or error-free service. Any exclusion or limitation applies only to the extent permitted by applicable law. These terms do not exclude liability that cannot lawfully be excluded or override obligations expressly accepted in a written sales agreement."]],
    },
    {
      id: "section-12",
      heading: "12. Privacy",
      paragraphs: [[
        "Our ",
        privacyPage,
        " explains how information submitted through this website is handled. Acknowledging a Privacy Policy is not permission for unrelated marketing or a waiver of applicable privacy rights.",
      ]],
    },
    {
      id: "section-13",
      heading: "13. Updates",
      paragraphs: [["We may update these terms for future website use by posting a revised version with an updated date and providing additional notice where required. Updates do not retroactively change an accepted transaction or remove accrued rights. If a provision is unenforceable, the remaining provisions continue to apply to the extent permitted by law."]],
    },
    {
      id: "section-14",
      heading: "14. Questions and contact",
      paragraphs: [[
        "For questions about these Terms of Use or a website issue, contact CEB WHOLESALE INC. at ",
        privacyEmail,
        " or through our ",
        contactPage,
        ". Include the relevant request reference where available. Report suspected errors so we can review them.",
      ]],
    },
  ],
};
