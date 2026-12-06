export function mountAdminQuote(): void {
  const form = document.querySelector<HTMLFormElement>("#quote-offer");
  const status = document.querySelector<HTMLElement>("#quote-admin-status");
  const preview = document.querySelector<HTMLElement>("#quote-preview");
  if (!form || !status) return;
  const id = form.dataset.quoteId ?? "";
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  const sendKey = `ceb-quote-send:${id}`;
  if (!form.dataset.emailReady || form.dataset.emailReady === "false") {
    status.textContent = `Sending is unavailable until ${form.dataset.emailMissing || "the email settings"} are configured. Drafts can still be saved.`;
  }
  const payload = () => ({
    csrf,
    recipientEmail: value("recipient"),
    subject: value("subject"),
    greeting: value("greeting"),
    message: value("message"),
    validUntil: value("validUntil"),
    shipping: value("shipping"),
    tax: value("tax"),
    terms: value("terms"),
    internalNote: value("internalNote"),
    lines: [...form.querySelectorAll<HTMLTableRowElement>("[data-offer-line]")].map((row) => ({
      id: row.dataset.itemId,
      offeredQuantity: row.querySelector<HTMLInputElement>("[data-offered]")?.value ?? "",
      unitPrice: row.querySelector<HTMLInputElement>("[data-price]")?.value ?? "",
      customerNote: row.querySelector<HTMLTextAreaElement>("[data-note]")?.value ?? "",
      excluded: row.querySelector<HTMLInputElement>("[data-exclude]")?.checked === true,
    })),
  });
  const post = async (path: string, extra: Record<string, unknown> = {}) => {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ...payload(), ...extra }),
    });
    const body = await response.json().catch(() => ({})) as { error?: string; ok?: boolean; text?: string; subject?: string; uncertain?: boolean; alreadySent?: boolean };
    return { response, body };
  };
  form.querySelector("[data-save-draft]")?.addEventListener("click", async () => {
    status.textContent = "Saving…";
    const { response, body } = await post(`/api/admin/quotes/${id}/draft/`);
    status.textContent = response.ok ? "Draft saved." : body.error || "The draft could not be saved.";
    if (response.ok) await saveStatus();
  });
  form.querySelector("[data-preview]")?.addEventListener("click", async () => {
    status.textContent = "Preparing preview…";
    const { response, body } = await post(`/api/admin/quotes/${id}/preview/`);
    if (!response.ok || !preview) {
      status.textContent = body.error || "The preview could not be prepared.";
      return;
    }
    preview.hidden = false;
    preview.textContent = `Subject: ${body.subject ?? ""}\n\n${body.text ?? ""}`;
    status.textContent = "Preview saved. The matching PDF is downloading.";
    window.open(`/api/admin/quotes/${id}/quotation-pdf/`, "_blank", "noopener");
  });
  form.querySelector("[data-send]")?.addEventListener("click", async () => {
    if (form.dataset.emailReady !== "true") {
      status.textContent = `Sending is unavailable until ${form.dataset.emailMissing || "the email settings"} are configured.`;
      return;
    }
    const quoted = form.querySelector<HTMLSelectElement>("[name=status]")?.value === "quoted";
    const resend = quoted && window.confirm("Send a new revision of this quotation?");
    if (quoted && !resend) return;
    const uncertain = status.dataset.uncertain === "true";
    if (uncertain && !window.confirm("A previous send may already have been accepted. Send again only if you confirmed the customer did not receive it.")) return;
    status.textContent = "Sending…";
    let key = sessionStorage.getItem(sendKey);
    if (!key || resend) key = crypto.randomUUID();
    sessionStorage.setItem(sendKey, key);
    const { response, body } = await post(`/api/admin/quotes/${id}/send/`, {
      idempotencyKey: key,
      resend,
      confirmUncertain: uncertain,
    });
    if (response.ok) {
      sessionStorage.removeItem(sendKey);
      status.dataset.uncertain = "false";
      status.textContent = body.alreadySent ? "This send was already accepted." : "The email provider accepted the quotation.";
      window.setTimeout(() => window.location.reload(), 600);
      return;
    }
    status.dataset.uncertain = body.uncertain ? "true" : "false";
    status.textContent = body.error || "The quotation was not sent. The draft is still saved.";
  });

  function value(name: string): string {
    const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
    return field?.value ?? "";
  }

  async function saveStatus() {
    const response = await fetch(`/api/admin/quotes/${id}/update/`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ csrf, status: value("status"), internalNote: value("internalNote") }),
    });
    if (!response.ok && status) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      status.textContent = body.error || status.textContent;
    }
  }
}
