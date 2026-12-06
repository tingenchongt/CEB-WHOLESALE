import { readFile } from "node:fs/promises";
import path from "node:path";
import type { APIRoute } from "astro";

export const prerender = false;

const types: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export const GET: APIRoute = async ({ params }) => {
  const name = params.name ?? "";
  if (!/^[A-Za-z0-9.-]+\.(?:jpg|jpeg|png|webp)$/.test(name)) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const bytes = await readFile(path.join(process.cwd(), "data", "uploads", name));
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": types[path.extname(name).toLowerCase()] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
};
