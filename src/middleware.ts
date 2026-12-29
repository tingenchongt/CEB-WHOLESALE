import { defineMiddleware } from "astro:middleware";
import { privateNoStore, readSession } from "./lib/auth";

export const onRequest = defineMiddleware(async (context, next) => {
  const path = new URL(context.request.url).pathname;
  if (path.startsWith("/api/admin/login") || path.startsWith("/api/admin/register")) return next();
  const adminPage = path.startsWith("/admin/");
  const adminApi = path.startsWith("/api/admin/");
  if (!adminPage && !adminApi) return next();

  const admin = await readSession(context.cookies);
  if (!admin) {
    if (adminApi) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: privateNoStore() });
    }
    return context.redirect("/admin-login/");
  }
  context.locals.admin = admin;
  const response = await next();
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
});
