import { Service } from "@/pages/ui/services/models/service";

function resolveStringValue(service: Service, source: string, key: string) {
  if (source === "env") return service.environment.variables[key] ?? "";
  if (source === "service") {
    const value = service[key as keyof Service];
    return typeof value === "string" ? value : "";
  }
  return "";
}

function base64UrlEncode(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function generateJwtPlaceholder(service: Service, source: string, key: string) {
  const secret = resolveStringValue(service, source, key);
  if (!secret) return "";

  const now = Math.floor(Date.now() / 1000);
  const encoder = new TextEncoder();
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = base64UrlEncode(encoder.encode(JSON.stringify({
    sub: service.environment.variables.FILEBROWSER_JWT_SUB ?? "user",
    groups: ["admin"],
    iat: now,
    exp: now + 3600,
  })));
  const unsignedToken = `${header}.${body}`;
  const cryptoKey = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(unsignedToken));
  return encodeURIComponent(`${unsignedToken}.${base64UrlEncode(new Uint8Array(signature))}`);
}

export async function interpolateVariables(service: Service, pathArgs?: string): Promise<string> {
  if (!pathArgs) return "";

  let result = pathArgs;
  for (const match of pathArgs.matchAll(/{{\s*([^}]+)\s*}}/g)) {
    const [prefix, key, secretKey] = match[1].split(".");
    const value = prefix === "jwt"
      ? await generateJwtPlaceholder(service, key, secretKey)
      : resolveStringValue(service, prefix, key);
    result = result.replace(match[0], value);
  }
  return result;
}
