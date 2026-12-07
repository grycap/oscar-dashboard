import axios from "axios";

type HealthCheckOptions = {
  endpoint: string;
  serviceName: string;
  token?: string;
  username: string;
  password: string;
  signal: AbortSignal;
  transport?: "fetch" | "axios";
  delay?: number;
  attempts?: number;
};

const healthClient = axios.create();

function authorizationFor(url: string, options: HealthCheckOptions): string | undefined {
  const target = new URL(url);
  const endpoint = new URL(options.endpoint);
  const serviceHostname = `${options.serviceName}.${endpoint.hostname}`.toLowerCase();
  const sameOrigin = target.origin === endpoint.origin;
  const serviceOrigin =
    (target.protocol === endpoint.protocol && target.port === endpoint.port &&
      target.hostname === serviceHostname);

  if (options.token !== undefined) {
    return sameOrigin || serviceOrigin ? `Bearer ${options.token}` : undefined;
  }
  if (!sameOrigin) return undefined;

  const bytes = new TextEncoder().encode(`${options.username}:${options.password}`);
  return `Basic ${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))}`;
}

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, delay);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export async function pollServiceHealth(url: string, options: HealthCheckOptions): Promise<boolean> {
  const { signal, transport = "fetch", delay = 6000, attempts = 20 } = options;
  const authorization = authorizationFor(url, options);
  const headers = authorization ? { Authorization: authorization } : undefined;
  let lastStatus: number | undefined;

  const request = async (method: "HEAD" | "GET") => {
    if (transport === "axios") {
      const response = await healthClient.request({
        url,
        method,
        headers,
        signal,
        validateStatus: () => true,
      });
      return response.status;
    }

    const response = await fetch(url, { method, mode: "cors", credentials: "omit", headers, signal });
    return response.status;
  };

  for (let attempt = 0; attempt < attempts && !signal.aborted; attempt++) {
    try {
      const headStatus = await request("HEAD");
      lastStatus = headStatus;
      if (headStatus >= 200 && headStatus < 300) return true;
      if (headStatus !== 503 && !signal.aborted) {
        const getStatus = await request("GET");
        lastStatus = getStatus;
        if (getStatus >= 200 && getStatus < 300) return true;
      }
    } catch (error) {
      lastStatus = undefined;
      if (!signal.aborted) {
        console.error(`Health check attempt ${attempt + 1} failed:`, error);
      }
    }

    if (attempt + 1 < attempts && !signal.aborted) {
      await waitForRetry(delay, signal);
    }
  }

  if (!signal.aborted) {
    const status = lastStatus === undefined ? "" : ` (last HTTP status: ${lastStatus})`;
    console.warn(`Health check for ${options.serviceName} failed after ${attempts} attempts${status}.`);
  }
  return false;
}
