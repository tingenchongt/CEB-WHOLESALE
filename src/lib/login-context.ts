export type LoginClient = {
  ip: string;
  userAgent: string;
  device: string;
  location: string;
};

const GEO_HEADER_SETS: Array<{ city: string[]; region: string[]; country: string[] }> = [
  { city: ["cf-ipcity", "cf-city"], region: ["cf-region", "cf-region-code"], country: ["cf-ipcountry"] },
  { city: ["x-vercel-ip-city"], region: ["x-vercel-ip-country-region"], country: ["x-vercel-ip-country"] },
  { city: ["cloudfront-viewer-city"], region: ["cloudfront-viewer-country-region", "cloudfront-viewer-country-region-name"], country: ["cloudfront-viewer-country"] },
  { city: ["x-appengine-city"], region: ["x-appengine-region"], country: ["x-appengine-country"] },
  { city: ["x-geo-city"], region: ["x-geo-region"], country: ["x-geo-country"] },
  { city: ["x-nf-city"], region: ["x-nf-region"], country: ["x-nf-country"] },
];

function headerValue(headers: Headers, names: string[]): string {
  for (const name of names) {
    const raw = headers.get(name)?.trim() ?? "";
    if (!raw || raw === "XX" || raw === "T1") continue;
    try {
      return decodeURIComponent(raw.replace(/\+/g, " ")).trim();
    } catch {
      return raw;
    }
  }
  return "";
}

function isPrivateIp(ip: string): boolean {
  const value = ip.trim().toLowerCase().replace(/^::ffff:/, "");
  if (!value || value === "unknown" || value === "localhost") return true;
  if (value === "::1" || value === "127.0.0.1") return true;
  if (value.startsWith("10.") || value.startsWith("192.168.") || value.startsWith("127.")) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(value)) return true;
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80:")) return true;
  return false;
}

export function describeDevice(userAgent: string): string {
  const ua = userAgent.trim();
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) && !/Chromium/.test(ua) ? "Chrome"
    : /Safari\//.test(ua) && !/Chrome\//.test(ua) ? "Safari"
    : /Chromium\//.test(ua) ? "Chromium"
    : "Browser";
  const system = /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Android/.test(ua) ? "Android"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /Windows/.test(ua) ? "Windows"
    : /Linux/.test(ua) ? "Linux"
    : "Unknown OS";
  return `${browser} on ${system}`;
}

export function approximateLocation(headers: Headers, ip: string): string {
  try {
    for (const set of GEO_HEADER_SETS) {
      const city = headerValue(headers, set.city);
      const region = headerValue(headers, set.region);
      const country = headerValue(headers, set.country);
      const parts = [city, region, country].filter(Boolean);
      if (parts.length) return parts.join(", ");
    }
  } catch {
    // Location is optional. A header parse error must not stop sign-in.
  }
  return isPrivateIp(ip) ? "Local network" : "Unknown";
}

export function readLoginClient(request: Request, ip: string): LoginClient {
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 400);
  return {
    ip: ip.slice(0, 80) || "unknown",
    userAgent,
    device: describeDevice(userAgent),
    location: approximateLocation(request.headers, ip),
  };
}
