import { countries, phoneCountries } from "../data/countries";
import { company } from "../data/site";
import { renderQuotePdf, type QuotePdfData } from "../lib/quote-pdf";
import { quoteWhatsappHref, quoteWhatsappText } from "../lib/quote-whatsapp";
import { mountCountryPicker } from "./country-picker";
import { starterMessage, validateQuoteSubmission } from "../lib/quote-fields";
import { addLine, CART_EVENT, cartTotals, normalizeQuantity, readCart, removeLine, replaceLine, setLineQuantity, writeCart, type CartLine } from "./quote-cart";
import { loadPublicCatalog } from "./quote-cart-ui";

type PublicCard = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  image: string;
};

const SUCCESS_KEY = "ceb-quote-success";
const IDEM_KEY = "ceb-quote-idem";

function applyQuoteLink(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search);
  const product = params.get("product")?.trim() ?? "";
  const query = params.get("q")?.trim() ?? "";
  if (product && !root.dataset.product) root.dataset.product = product;
  if (params.get("browse") === "1" && !root.dataset.browse) root.dataset.browse = "1";
  if (query && !root.dataset.query) root.dataset.query = query;
  const seeded = starterMessage(params.get("inquiry")?.trim() ?? "");
  const message = root.querySelector<HTMLTextAreaElement>('textarea[name="message"]');
  if (seeded && message && !message.value.trim()) message.value = seeded;
}

export function mountQuotePage(root: HTMLElement): void {
  applyQuoteLink(root);
  const form = root.querySelector<HTMLFormElement>("#quote-form");
  const success = root.querySelector<HTMLElement>("#quote-success");
  const picker = root.querySelector<HTMLElement>("#quote-picker");
  const editor = root.querySelector<HTMLElement>("#quote-editor");
  if (!form || !success || !picker || !editor) return;

  let catalog: PublicCard[] = [];
  let catalogState: "loading" | "ready" | "error" = "loading";
  let replaceId = "";
  let pickerTrigger: HTMLElement | null = null;
  let editorTrigger: HTMLElement | null = null;
  let sending = false;
  let pickerMatches: PublicCard[] = [];
  let pickerFadeFrame = 0;
  let pageScroll = 0;
  let pageLocked = false;
  const pickerScroller = picker.querySelector<HTMLElement>("[data-picker-scroller]");

  const byId = () => new Map(catalog.map((product) => [product.id, product]));

  if ((root.dataset.product || root.dataset.browse === "1") && sessionStorage.getItem(SUCCESS_KEY)) {
    sessionStorage.removeItem(SUCCESS_KEY);
  }

  const prefill = () => {
    if (sessionStorage.getItem(SUCCESS_KEY)) return;
    const productId = root.dataset.product ?? "";
    if (!productId || sessionStorage.getItem(`ceb-quote-prefill:${productId}`)) return;
    const lines = readCart();
    if (!lines.some((line) => line.id === productId)) {
      const next = addLine(lines, productId, 1);
      if (next.quantity) writeCart(next.lines);
    }
    sessionStorage.setItem(`ceb-quote-prefill:${productId}`, "1");
  };

  const renderEditor = (lines: CartLine[], products: Map<string, PublicCard>) => {
    const body = editor.querySelector<HTMLElement>("[data-editor-lines]");
    if (!body) return;
    if (!lines.length) {
      body.innerHTML = `<p class="quote-empty">Your quote cart is empty. Add the products you want priced.</p>`;
      return;
    }
    body.innerHTML = lines.map((line) => editorLine(line, products.get(line.id))).join("");
  };

  const renderList = () => {
    const lines = readCart();
    const list = root.querySelector<HTMLElement>("[data-quote-lines]");
    const totals = root.querySelector<HTMLElement>("[data-quote-totals]");
    const more = root.querySelector<HTMLElement>("[data-quote-more]");
    const edit = root.querySelector<HTMLButtonElement>("[data-open-editor]");
    if (!list || !totals) return;
    const products = byId();
    const summary = cartTotals(lines);
    const productLabel = summary.products === 1 ? "product" : "products";
    const unitLabel = summary.units === 1 ? "unit" : "units";
    totals.textContent = `${summary.products} ${productLabel} · ${summary.units.toLocaleString("en-US")} requested ${unitLabel}`;
    if (!lines.length) {
      list.innerHTML = `<p class="quote-empty">Your quote cart is empty. Add the products you want priced.</p>`;
    } else {
      list.innerHTML = `<ul class="quote-preview">${lines.slice(0, 3).map((line) => previewLine(line, products.get(line.id))).join("")}</ul>`;
    }
    if (more) {
      const extra = lines.length - 3;
      more.hidden = extra <= 0;
      more.textContent = extra > 0 ? `+ ${extra.toLocaleString("en-US")} more ${extra === 1 ? "product" : "products"}` : "";
    }
    if (edit) {
      const count = summary.products.toLocaleString("en-US");
      edit.textContent = window.matchMedia("(max-width: 700px)").matches ? `Edit cart (${count})` : `View all / Edit cart (${count})`;
    }
    if (editor.hidden) return;
    const editingQuantity = editor.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.matches("[data-line-qty]");
    if (editingQuantity) syncEditorQuantities(lines);
    else renderEditor(lines, products);
  };

  const syncEditorQuantities = (lines: CartLine[]) => {
    const body = editor.querySelector<HTMLElement>("[data-editor-lines]");
    if (!body) return;
    const rendered = [...body.querySelectorAll<HTMLInputElement>("[data-line-qty]")].map((input) => input.dataset.lineQty ?? "");
    if (rendered.join("\n") !== lines.map((line) => line.id).join("\n")) {
      renderEditor(lines, byId());
      return;
    }
    for (const line of lines) {
      const input = body.querySelector<HTMLInputElement>(`[data-line-qty="${CSS.escape(line.id)}"]`);
      if (input && document.activeElement !== input) input.value = String(line.quantity);
    }
  };

  const openEditor = (trigger: HTMLElement) => {
    editorTrigger = trigger;
    editor.hidden = false;
    if (!pageLocked) lockPage();
    renderEditor(readCart(), byId());
    editor.querySelector<HTMLElement>("[data-editor-close]")?.focus({ preventScroll: true });
  };

  const closeEditor = () => {
    editor.hidden = true;
    if (picker.hidden) unlockPage();
    editorTrigger?.focus({ preventScroll: true });
    editorTrigger = null;
  };

  const showErrors = (errors: Record<string, string>) => {
    let first: HTMLElement | null = null;
    form.querySelectorAll<HTMLElement>("[data-error]").forEach((node) => {
      const key = node.dataset.error ?? "";
      const message = errors[key] ?? "";
      node.hidden = !message;
      node.textContent = message;
      if (key === "items") {
        const add = root.querySelector<HTMLButtonElement>("[data-open-picker]");
        if (add) {
          if (message) {
            add.setAttribute("aria-invalid", "true");
            if (!node.id) node.id = `quote-error-${key}`;
            add.setAttribute("aria-describedby", node.id);
            first ??= add;
          } else {
            add.setAttribute("aria-invalid", "false");
            add.removeAttribute("aria-describedby");
          }
        }
        return;
      }
      const fieldName = ({
        firstName: "first-name",
        lastName: "last-name",
        company: "company",
        email: "email",
        phone: "phone",
        country: "country",
        cityPostal: "city-postal",
        message: "message",
      } as Record<string, string>)[key];
      const named = fieldName ? form.querySelector<HTMLElement>(`[name="${fieldName}"]`) : null;
      const field = named instanceof HTMLInputElement && named.type === "hidden"
        ? form.querySelector<HTMLElement>(`[data-field-for="${fieldName}"]`) ?? named
        : named;
      if (!field) return;
      if (message) {
        field.setAttribute("aria-invalid", "true");
        if (!node.id) node.id = `quote-error-${key}`;
        field.setAttribute("aria-describedby", node.id);
        first ??= field;
      } else {
        field.setAttribute("aria-invalid", "false");
        field.removeAttribute("aria-describedby");
      }
    });
    const banner = root.querySelector<HTMLElement>("#quote-form-error");
    if (banner) {
      const messages = Object.values(errors).filter(Boolean);
      banner.hidden = messages.length === 0;
      banner.textContent = messages[0] ?? "";
    }
    return first;
  };

  const pickerProducts = () => {
    const search = (picker.querySelector<HTMLInputElement>("[data-picker-search]")?.value ?? "").trim().toLowerCase();
    const brand = picker.querySelector<HTMLSelectElement>("[data-picker-brand]")?.value ?? "";
    const category = picker.querySelector<HTMLSelectElement>("[data-picker-category]")?.value ?? "";
    return catalog.filter((product) => {
      if (brand && product.brand !== brand) return false;
      if (category && product.category !== category) return false;
      if (!search) return true;
      return [product.name, product.brand, product.model, product.sku, product.upc].filter(Boolean).join(" ").toLowerCase().includes(search);
    });
  };

  const pickerGrid = (cards: string) => {
    const grid = document.createElement("div");
    grid.className = "quote-picker-grid";
    grid.innerHTML = cards;
    return grid;
  };

  const pickerStatus = (message: string) => {
    const note = document.createElement("p");
    note.className = "quote-picker-status";
    note.textContent = message;
    return note;
  };

  const renderPicker = () => {
    const count = picker.querySelector<HTMLElement>("[data-picker-count]");
    if (!pickerScroller || !count || picker.hidden) return;
    pickerScroller.scrollTop = 0;
    if (catalogState === "loading") {
      count.textContent = "Loading products…";
      const skeletons = Array.from({ length: 8 }, () => `<article class="picker-card picker-skeleton" aria-hidden="true"><div class="picker-photo"></div><div class="picker-skel"></div><div class="picker-skel picker-skel-short"></div><div class="picker-skel"></div></article>`).join("");
      pickerScroller.replaceChildren(pickerGrid(skeletons));
      return;
    }
    if (catalogState === "error") {
      count.textContent = "Products unavailable";
      pickerScroller.replaceChildren(pickerStatus("The product list could not be loaded. Your saved quote list is still on this page."));
      return;
    }
    pickerMatches = pickerProducts();
    count.textContent = `${pickerMatches.length} of ${catalog.length} products`;
    if (!pickerMatches.length) {
      pickerScroller.replaceChildren(pickerStatus("No products match. Try another model, SKU, or UPC."));
      return;
    }
    pickerScroller.replaceChildren(pickerGrid(pickerMatches.map((product, index) => pickerCard(product, replaceId, index)).join("")));
  };

  const schedulePickerRender = () => {
    if (picker.hidden) return;
    renderPicker();
  };

  const lockPage = () => {
    if (pageLocked) return;
    pageScroll = window.scrollY;
    pageLocked = true;
    document.body.style.position = "fixed";
    document.body.style.top = `-${pageScroll}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
  };

  const unlockPage = () => {
    if (!pageLocked) return;
    pageLocked = false;
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    window.scrollTo(0, pageScroll);
  };

  const openPicker = (trigger: HTMLElement, nextReplaceId = "") => {
    replaceId = nextReplaceId;
    pickerTrigger = trigger;
    const banner = picker.querySelector<HTMLElement>("[data-picker-replace]");
    const title = picker.querySelector<HTMLElement>("#quote-picker-title");
    const product = byId().get(replaceId);
    const kept = readCart().find((line) => line.id === replaceId)?.quantity;
    if (title) title.textContent = product ? `Change ${product.name}` : "Add products";
    if (banner) {
      banner.hidden = !product || kept == null;
      banner.textContent = product && kept != null ? `The requested quantity stays ${kept.toLocaleString("en-US")}.` : "";
    }
    picker.hidden = false;
    lockPage();
    if (pickerFadeFrame) cancelAnimationFrame(pickerFadeFrame);
    picker.classList.remove("is-open");
    pickerFadeFrame = requestAnimationFrame(() => {
      pickerFadeFrame = 0;
      if (!picker.hidden) picker.classList.add("is-open");
    });
    schedulePickerRender();
    picker.querySelector<HTMLInputElement>("[data-picker-search]")?.focus({ preventScroll: true });
  };

  const closePicker = () => {
    if (pickerFadeFrame) cancelAnimationFrame(pickerFadeFrame);
    pickerFadeFrame = 0;
    picker.classList.remove("is-open");
    picker.hidden = true;
    replaceId = "";
    if (editor.hidden) unlockPage();
    pickerTrigger?.focus({ preventScroll: true });
    pickerTrigger = null;
  };

  mountPhoneCode(form);
  mountCountryPicker({
    form,
    button: form.querySelector<HTMLButtonElement>("#quote-country-button"),
    input: form.querySelector<HTMLInputElement>('input[name="country"]'),
    countries,
  });
  root.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const editCart = target?.closest<HTMLButtonElement>("[data-open-editor]");
    if (editCart) {
      openEditor(editCart);
      return;
    }
    const open = target?.closest<HTMLButtonElement>("[data-open-picker]");
    if (open) {
      const line = open.dataset.changeLine ?? "";
      openPicker(open, line);
      return;
    }
    const remove = target?.closest<HTMLButtonElement>("[data-remove-line]");
    if (remove) {
      writeCart(removeLine(readCart(), remove.dataset.removeLine ?? ""));
      return;
    }
  });
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (!input.dataset.lineQty) return;
    const quantity = normalizeQuantity(input.value);
    if (quantity == null) {
      showErrors({ quantity: "Enter a whole number of at least 1." });
      input.value = String(readCart().find((line) => line.id === input.dataset.lineQty)?.quantity ?? 1);
      return;
    }
    writeCart(setLineQuantity(readCart(), input.dataset.lineQty, quantity));
  });

  pickerScroller?.addEventListener("error", (event) => {
    const image = event.target;
    if (image instanceof HTMLImageElement) image.hidden = true;
  }, true);
  picker.addEventListener("input", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || target.matches("[data-picker-qty]")) return;
    schedulePickerRender();
  });
  picker.addEventListener("change", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target?.matches("[data-picker-brand], [data-picker-category]")) return;
    schedulePickerRender();
  });
  picker.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (target?.closest("[data-picker-close]")) closePicker();
    const scroll = target?.closest<HTMLButtonElement>("[data-picker-scroll]");
    if (scroll) {
      const scroller = picker.querySelector<HTMLElement>("[data-picker-scroller]");
      const amount = (scroller?.querySelector("article")?.getBoundingClientRect().height ?? 320) + 18;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller?.scrollBy({ top: Number(scroll.dataset.pickerScroll) * amount, behavior: reduced ? "auto" : "smooth" });
    }
    const choose = target?.closest<HTMLButtonElement>("[data-picker-choose]");
    if (!choose) return;
    const productId = choose.dataset.pickerChoose ?? "";
    const scope = choose.closest("article");
    if (replaceId) {
      const result = replaceLine(readCart(), replaceId, productId);
      if (!readCart().some((line) => line.id === replaceId)) {
        toast("That item is no longer in your quote.");
        closePicker();
        return;
      }
      writeCart(result.lines);
      const name = byId().get(productId)?.name ?? "That product";
      toast(result.merged
        ? `Combined with ${name}. The quantity is now ${result.quantity.toLocaleString("en-US")}.`
        : `${name} replaced the selected product. The requested quantity stays ${result.quantity.toLocaleString("en-US")}.`);
      closePicker();
      return;
    }
    const quantity = normalizeQuantity(scope?.querySelector<HTMLInputElement>("[data-picker-qty]")?.value ?? "1");
    if (quantity == null) {
      toast("Enter a whole number of at least 1.");
      return;
    }
    const result = addLine(readCart(), productId, quantity);
    if (!result.quantity) {
      toast("Your quote list is full. Remove a product before adding another.");
      return;
    }
    writeCart(result.lines);
    const name = byId().get(productId)?.name ?? "That product";
    toast(result.merged ? `${name} is now ${result.quantity.toLocaleString("en-US")} units in your quote.` : `Added ${name}. Quantity: ${result.quantity.toLocaleString("en-US")}.`);
  });
  picker.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePicker();
    }
    if (event.key === "Tab") trap(picker, event);
  });
  editor.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (target === editor || target?.closest("[data-editor-close]")) closeEditor();
  });
  editor.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor();
    }
    if (event.key === "Tab") trap(editor, event);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (sending) return;
    const lines = readCart();
    const unavailable = lines.filter((line) => catalog.length > 0 && !byId().has(line.id)).map((line) => line.id);
    if (unavailable.length) {
      showErrors({ items: "Remove products that are no longer listed, then submit again." })?.focus();
      renderList();
      return;
    }
    const data = new FormData(form);
    if (String(data.get("bot-field") ?? "").trim()) {
      const banner = root.querySelector<HTMLElement>("#quote-form-error");
      if (banner) {
        banner.hidden = false;
        banner.textContent = "We couldn't send your request. Please try again.";
      }
      return;
    }
    const idempotencyKey = sessionStorage.getItem(IDEM_KEY) || crypto.randomUUID();
    sessionStorage.setItem(IDEM_KEY, idempotencyKey);
    const body = {
      firstName: data.get("first-name"),
      lastName: data.get("last-name"),
      company: data.get("company"),
      email: data.get("email"),
      phoneCode: data.get("phone-code"),
      phone: data.get("phone"),
      inquiryType: "cart",
      country: data.get("country"),
      cityPostal: data.get("city-postal"),
      message: data.get("message"),
      items: lines.map((line) => ({ productId: line.id, quantity: line.quantity })),
      idempotencyKey,
    };
    const checked = validateQuoteSubmission(body);
    if (!checked.ok) {
      showErrors(checked.errors)?.focus();
      return;
    }
    const products = byId();
    const now = new Date();
    const reference = makeReference(now);
    const pdf: QuotePdfData = {
      reference,
      submittedAt: formatQuoteDate(now),
      firstName: checked.value.firstName,
      lastName: checked.value.lastName,
      company: checked.value.company,
      email: checked.value.email,
      phone: checked.value.phone,
      country: checked.value.country,
      cityPostal: checked.value.cityPostal,
      message: checked.value.message,
      items: checked.value.items.map((item) => {
        const product = products.get(item.productId);
        return {
          name: product?.name || "Product",
          model: product?.model || null,
          sku: product?.sku || null,
          upc: product?.upc || null,
          quantity: item.quantity,
        };
      }),
    };
    const items = pdf.items.map((item) => ({ name: item.name, model: item.model || "", quantity: item.quantity }));
    const href = quoteWhatsappHref(quoteWhatsappText({ ...checked.value, items, pdfName: `${reference}.pdf` }));
    const saved = {
      href,
      pdf,
      productCount: lines.length,
      unitCount: lines.reduce((sum, line) => sum + line.quantity, 0),
      items,
    };
    sending = true;
    showErrors({});
    sessionStorage.removeItem(IDEM_KEY);
    sessionStorage.setItem(SUCCESS_KEY, JSON.stringify(saved));
    showSuccess(saved);
    openWhatsapp(href);
    void downloadQuotePdf(pdf);
    sending = false;
  });

  root.querySelector("#quote-download")?.addEventListener("click", () => {
    const current = readSuccess();
    if (current) void downloadQuotePdf(current.pdf);
  });
  root.querySelector("#quote-another")?.addEventListener("click", () => {
    sessionStorage.removeItem(SUCCESS_KEY);
    sessionStorage.removeItem(IDEM_KEY);
    success.hidden = true;
    form.hidden = false;
    root.querySelector<HTMLElement>("[data-quote-live]")?.removeAttribute("hidden");
    const submitted = root.querySelector<HTMLElement>("[data-quote-submitted]");
    if (submitted) submitted.hidden = true;
    form.querySelector<HTMLInputElement>('input[name="first-name"]')?.focus();
  });

  window.addEventListener(CART_EVENT, renderList);
  prefill();
  renderList();
  const saved = readSuccess();
  if (saved) showSuccess(saved);

  void loadPublicCatalog().then((products) => {
    catalog = products;
    catalogState = "ready";
    fillFilters(picker, products);
    if (root.dataset.query) {
      const search = picker.querySelector<HTMLInputElement>("[data-picker-search]");
      if (search) search.value = root.dataset.query;
    }
    renderList();
    if (root.dataset.browse === "1" && picker.hidden) {
      const trigger = root.querySelector<HTMLElement>("[data-open-picker]") ?? form;
      openPicker(trigger);
    } else if (!picker.hidden) schedulePickerRender();
  }).catch(() => {
    catalogState = "error";
    if (!picker.hidden) schedulePickerRender();
    toast("The product list could not be loaded. Your saved quote list is still on this page.");
  });

  function showSuccess(saved: { href: string; pdf: QuotePdfData; productCount?: number; unitCount?: number; items?: { name: string; model: string; quantity: number }[] }) {
    form.hidden = true;
    success.hidden = false;
    const whatsapp = success.querySelector<HTMLAnchorElement>("#quote-whatsapp");
    if (whatsapp) whatsapp.href = saved.href;
    const pdfName = success.querySelector<HTMLElement>("[data-pdf-name]");
    if (pdfName) pdfName.textContent = `${saved.pdf.reference}.pdf`;
    const successTotals = success.querySelector<HTMLElement>("[data-success-totals]");
    const products = saved.productCount ?? 0;
    const units = saved.unitCount ?? 0;
    if (successTotals) successTotals.textContent = `${products} ${products === 1 ? "product" : "products"} · ${units.toLocaleString("en-US")} requested ${units === 1 ? "unit" : "units"}`;
    root.querySelector<HTMLElement>("[data-quote-live]")?.setAttribute("hidden", "");
    const submitted = root.querySelector<HTMLElement>("[data-quote-submitted]");
    if (submitted) {
      submitted.hidden = false;
      const heading = submitted.querySelector<HTMLElement>("[data-submitted-reference]");
      const totals = submitted.querySelector<HTMLElement>("[data-submitted-totals]");
      const list = submitted.querySelector<HTMLElement>("[data-submitted-lines]");
      if (heading) heading.textContent = company.whatsappDisplay;
      const products = saved.productCount ?? 0;
      const units = saved.unitCount ?? 0;
      if (totals) totals.textContent = `${products} ${products === 1 ? "product" : "products"} · ${units.toLocaleString("en-US")} requested ${units === 1 ? "unit" : "units"}`;
      if (list) {
        list.innerHTML = (saved.items ?? []).map((item) => `<li class="quote-preview-line"><div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.model || "Model unavailable")}</span></div><span class="quote-preview-qty">Qty ${item.quantity.toLocaleString("en-US")}</span></li>`).join("");
      }
    }
    success.focus();
  }
}

function previewLine(line: CartLine, product: PublicCard | undefined): string {
  const name = product?.name ?? "This product is no longer listed";
  const model = product?.model ? escapeHtml(product.model) : "Model unavailable";
  const image = product?.image ? `<img src="${escapeHtml(product.image)}" alt="" />` : "";
  return `<li class="quote-preview-line">
    <div class="quote-preview-photo">${image}</div>
    <div>
      <strong>${escapeHtml(name)}</strong>
      <span>${model}</span>
    </div>
    <span class="quote-preview-qty">Qty ${line.quantity.toLocaleString("en-US")}</span>
  </li>`;
}

function editorLine(line: CartLine, product: PublicCard | undefined): string {
  const missing = !product;
  const name = product?.name ?? "This product is no longer listed";
  const model = product?.model ? `Model: ${escapeHtml(product.model)}` : "Model unavailable";
  const image = product?.image ? `<img src="${escapeHtml(product.image)}" alt="" />` : "";
  return `<article class="quote-editor-line">
    <div class="quote-editor-photo">${image}</div>
    <div>
      <h3>${escapeHtml(name)}</h3>
      <p>${model}</p>
      ${missing ? `<p class="quote-missing">Remove this product before submitting. It is no longer in the catalog.</p>` : ""}
      <label>Quantity <input data-line-qty="${escapeHtml(line.id)}" inputmode="numeric" value="${line.quantity}" aria-label="Quantity for ${escapeHtml(name)}" /></label>
      <div class="quote-editor-actions">
        ${missing ? "" : `<button type="button" data-open-picker data-change-line="${escapeHtml(line.id)}">Change product</button>`}
        <button type="button" data-remove-line="${escapeHtml(line.id)}">Remove</button>
      </div>
    </div>
  </article>`;
}

function pickerCard(product: PublicCard, replaceId: string, index: number): string {
  const model = product.model ? `Model: ${escapeHtml(product.model)}` : "";
  const loading = index < 8 ? "eager" : "lazy";
  const photo = `<div class="picker-photo"><img src="${escapeHtml(product.image)}" alt="" width="320" height="240" decoding="async" loading="${loading}" /></div><h3>${escapeHtml(product.name)}</h3><p class="picker-model">${model}</p>`;
  const action = replaceId
    ? `<button class="picker-use" type="button" data-picker-choose="${escapeHtml(product.id)}">Use this product</button>`
    : `<label>Quantity <input data-picker-qty inputmode="numeric" value="1" aria-label="Quantity for ${escapeHtml(product.name)}" /></label><button class="picker-use" type="button" data-picker-choose="${escapeHtml(product.id)}">Add to quote</button>`;
  return `<article class="picker-card${replaceId ? " is-replace" : ""}" data-product-id="${escapeHtml(product.id)}">${photo}<div class="picker-actions">${action}</div></article>`;
}

function fillFilters(picker: HTMLElement, products: PublicCard[]) {
  fillSelect(picker.querySelector("[data-picker-brand]"), unique(products.map((product) => product.brand)), "All brands");
  fillSelect(picker.querySelector("[data-picker-category]"), unique(products.map((product) => product.category)), "All categories");
}

function fillSelect(select: HTMLSelectElement | null, values: string[], label: string) {
  if (!select || select.options.length > 1) return;
  select.innerHTML = `<option value="">${label}</option>` + values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function makeReference(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const stamp = ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value ?? "00").join("");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `QR-${stamp}-${suffix}`;
}

function formatQuoteDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function downloadQuotePdf(data: QuotePdfData): Promise<void> {
  let logo: Uint8Array | null = null;
  try {
    const response = await fetch("/images/ceb-mark.png");
    if (response.ok) logo = new Uint8Array(await response.arrayBuffer());
  } catch {
    logo = null;
  }
  const bytes = await renderQuotePdf(data, logo);
  const blob = new Blob([Uint8Array.from(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${data.reference}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openWhatsapp(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.append(link);
  link.click();
  link.remove();
}

function readSuccess(): { href: string; pdf: QuotePdfData; productCount?: number; unitCount?: number; items?: { name: string; model: string; quantity: number }[] } | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(SUCCESS_KEY) ?? "") as { href?: string; pdf?: QuotePdfData; productCount?: number; unitCount?: number; items?: { name: string; model: string; quantity: number }[] };
    if (!parsed.href || !parsed.href.startsWith("https://api.whatsapp.com/send/") || !parsed.pdf?.reference || !Array.isArray(parsed.pdf.items)) return null;
    return { href: parsed.href, pdf: parsed.pdf, productCount: parsed.productCount, unitCount: parsed.unitCount, items: parsed.items };
  } catch {
    return null;
  }
}

function trap(root: HTMLElement, event: KeyboardEvent) {
  const items = [...root.querySelectorAll<HTMLElement>("a, button, input, select, textarea")].filter((item) => !item.closest("[hidden]") && item.tabIndex !== -1);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function toast(message: string) {
  let node = document.querySelector<HTMLElement>("[data-quote-toast]");
  if (!node) {
    node = document.createElement("div");
    node.dataset.quoteToast = "";
    node.setAttribute("role", "status");
    node.setAttribute("aria-live", "polite");
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.dataset.show = "true";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character] ?? character);
}

function mountPhoneCode(form: HTMLFormElement): void {
  const button = form.querySelector<HTMLButtonElement>("#quote-code-button");
  const hidden = form.querySelector<HTMLInputElement>('input[name="phone-code"]');
  if (!button || !hidden || button.dataset.ready === "true") return;
  button.dataset.ready = "true";
  const panel = document.createElement("div");
  panel.className = "quote-code-panel";
  panel.hidden = true;
  panel.innerHTML = `<input type="search" aria-label="Search countries" placeholder="Search country or code" autocomplete="off" /><ul id="quote-code-list" class="quote-code-list" role="listbox"></ul>`;
  document.body.append(panel);
  const search = panel.querySelector<HTMLInputElement>("input")!;
  const list = panel.querySelector<HTMLUListElement>("ul")!;
  let active = 0;
  let open = false;
  const labelFor = (country: { name: string; dial: string }) => `${country.name} (${country.dial})`;
  const current = () => phoneCountries.find((country) => labelFor(country) === button.dataset.country) ?? phoneCountries[0];
  const matches = () => {
    const query = search.value.trim().toLowerCase();
    return phoneCountries.filter((country) => !query || country.name.toLowerCase().includes(query) || country.dial.includes(query));
  };
  const paint = () => {
    const items = matches();
    active = Math.min(active, Math.max(items.length - 1, 0));
    list.replaceChildren(...items.map((country, index) => {
      const item = document.createElement("li");
      const option = document.createElement("button");
      option.type = "button";
      option.role = "option";
      option.dataset.dial = country.dial;
      option.dataset.country = country.name;
      option.textContent = labelFor(country);
      option.setAttribute("aria-selected", index === active ? "true" : "false");
      option.id = `quote-code-option-${index}`;
      item.append(option);
      return item;
    }));
    const selected = list.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (selected) button.setAttribute("aria-activedescendant", selected.id);
  };
  const place = () => {
    const rect = button.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const upward = below < 200 && above > below;
    const room = Math.max(120, Math.min(280, (upward ? above : below) - 16));
    panel.style.width = `${Math.max(rect.width, 260)}px`;
    panel.style.left = `${Math.min(rect.left, window.innerWidth - Math.max(rect.width, 260) - 8)}px`;
    panel.style.maxHeight = `${room}px`;
    if (upward) {
      panel.style.top = "auto";
      panel.style.bottom = `${window.innerHeight - rect.top + 6}px`;
    } else {
      panel.style.bottom = "auto";
      panel.style.top = `${rect.bottom + 6}px`;
    }
  };
  const choose = (name: string, dial: string) => {
    hidden.value = dial;
    button.dataset.country = labelFor({ name, dial });
    button.textContent = button.dataset.country;
    close();
    button.focus();
  };
  const close = () => {
    open = false;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.removeAttribute("aria-activedescendant");
  };
  const show = () => {
    open = true;
    search.value = "";
    active = Math.max(0, matches().findIndex((country) => labelFor(country) === button.dataset.country));
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    paint();
    place();
    search.focus();
  };
  button.dataset.country = "United States (+1)";
  button.addEventListener("click", () => open ? close() : show());
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      show();
    }
  });
  search.addEventListener("input", () => { active = 0; paint(); });
  search.addEventListener("keydown", (event) => {
    const items = matches();
    if (event.key === "ArrowDown") { event.preventDefault(); active = Math.min(active + 1, items.length - 1); paint(); }
    if (event.key === "ArrowUp") { event.preventDefault(); active = Math.max(active - 1, 0); paint(); }
    if (event.key === "Enter") {
      event.preventDefault();
      const country = items[active];
      if (country) choose(country.name, country.dial);
    }
    if (event.key === "Escape") { event.preventDefault(); close(); button.focus(); }
  });
  list.addEventListener("click", (event) => {
    const option = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-dial]");
    if (!option) return;
    choose(option.dataset.country ?? "", option.dataset.dial ?? "+1");
  });
  document.addEventListener("pointerdown", (event) => {
    if (!open) return;
    const target = event.target as Node;
    if (button.contains(target) || panel.contains(target)) return;
    close();
  });
  window.addEventListener("scroll", (event) => {
    if (!open || panel.contains(event.target as Node)) return;
    close();
  }, true);
  form.addEventListener("reset", () => {
    hidden.value = "+1";
    button.dataset.country = "United States (+1)";
    button.textContent = button.dataset.country;
    close();
  });
}
