import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

const dir = await mkdtemp(path.join(tmpdir(), "ceb-contact-"));
process.env.DATABASE_URL = "";
process.env.PGLITE_DIR = dir;
const { validateContactMessage, submitContactMessage, listContactMessages, updateContactMessageStatus } = await import("./contact-messages.ts");

after(async () => {
  await rm(dir, { recursive: true, force: true });
});

const message = {
  name: "Avery Sample",
  email: "avery.sample@example.test",
  company: "Northwind Sample Buyers",
  topic: "order",
  orderReference: "PO-FICTION-1",
  message: "Please check this fictional order.",
  idempotencyKey: "66666666-6666-4666-8666-666666666666",
};

describe("contact messages", () => {
  it("requires a topic and keeps order references only for order support", () => {
    const missing = validateContactMessage({ ...message, topic: "" });
    assert.equal(missing.ok, false);
    const general = validateContactMessage({ ...message, topic: "general", orderReference: "PO-1" });
    assert.equal(general.ok, true);
    if (general.ok) assert.equal(general.value.orderReference, "");
  });

  it("saves one message and lists it separately from quote requests", async () => {
    const first = await submitContactMessage(message);
    const again = await submitContactMessage(message);
    assert.equal(again.id, first.id);
    assert.equal(again.replay, true);
    const listed = await listContactMessages();
    assert.equal(listed.filter((item) => item.id === first.id).length, 1);
    assert.equal(listed[0]?.status, "new");
    assert.equal(listed[0]?.topic, "order");
    const updated = await updateContactMessageStatus(first.id, "read");
    assert.deepEqual(updated, { ok: true });
    assert.equal((await listContactMessages("read"))[0]?.id, first.id);
  });
});
