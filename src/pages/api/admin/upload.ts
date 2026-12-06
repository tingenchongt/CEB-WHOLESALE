import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { APIRoute } from "astro";
import { privateNoStore, readSession, tokensMatch } from "../../../lib/auth";

export const prerender = false;

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = privateNoStore();
  const admin = await readSession(cookies);
  if (!admin) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers });
  const form = await request.formData();
  if (!tokensMatch(String(form.get("csrf") ?? ""), admin.csrf)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return new Response(JSON.stringify({ error: "Choose an image." }), { status: 400, headers });
  const extension = extensions[file.type];
  if (!extension || file.size > 5_000_000) {
    return new Response(JSON.stringify({ error: "Use a JPG, PNG, or WebP under 5 MB." }), { status: 400, headers });
  }
  const name = `${crypto.randomUUID()}.${extension}`;
  const directory = path.join(process.cwd(), "data", "uploads");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, name), Buffer.from(await file.arrayBuffer()));
  return new Response(JSON.stringify({ image: `/product-images/${name}` }), { status: 201, headers });
};
