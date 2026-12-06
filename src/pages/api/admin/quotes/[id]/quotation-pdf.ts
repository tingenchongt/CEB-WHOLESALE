import type { APIRoute } from "astro";
import { privateNoStore, readSession } from "../../../../../lib/auth";
import { quotationPdfForDraft, sentQuotationPdf } from "../../../../../lib/quote-quotation";

export const prerender = false;

export const GET: APIRoute = async ({ cookies, params, url }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin || admin.role !== "admin") return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const sendId = url.searchParams.get("send") ?? "";
  if (sendId) {
    const sent = await sentQuotationPdf(sendId);
    if (!sent) return new Response("Quotation not found.", { status: 404, headers });
    return pdfResponse(sent.pdf, sent.filename);
  }
  const draft = await quotationPdfForDraft(params.id ?? "");
  if ("error" in draft) return new Response(JSON.stringify({ error: draft.error }), { status: draft.error === "Quote request not found." ? 404 : 400, headers });
  return pdfResponse(draft.pdf, draft.filename);
};

function pdfResponse(pdf: Uint8Array, filename: string): Response {
  return new Response(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, "")}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
