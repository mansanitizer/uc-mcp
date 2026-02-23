const BASE_URL = "https://www.urbanclap.com/api/v2";

function getEnvOrThrow(key: string): string {
  const val = process.env[key];
  if (!val) {
    throw new Error(`Missing required env var: ${key}`);
  }
  return val;
}

function buildHeaders(sessionIdOverride?: string): Record<string, string> {
  const token = getEnvOrThrow("UC_BEARER_TOKEN");
  const deviceId = getEnvOrThrow("UC_DEVICE_ID");
  const sessionId = sessionIdOverride ?? getEnvOrThrow("UC_SESSION_ID");

  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*",
    Authorization: `Bearer ${token}`,
    "x-session-id": sessionId,
    "x-device-id": deviceId,
    "x-brand-key": "urbanCompany",
    "x-device-os": "web",
    "x-version-code": "4.273.58",
    "x-version-name": "web_v4.273.58",
    "x-preferred-language": "english",
    "react-bundle-version": "599",
    Origin: "https://www.urbancompany.com",
    Referer: "https://www.urbancompany.com/",
    "User-Agent":
      "Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36",
  };
}

function log(msg: string, data?: unknown): void {
  const timestamp = new Date().toISOString();
  console.error(`[UC-MCP ${timestamp}] ${msg}`);
  if (data !== undefined) {
    console.error(JSON.stringify(data, null, 2));
  }
}

export async function ucPost<T = unknown>(
  endpoint: string,
  body: unknown,
  opts?: { sessionId?: string }
): Promise<T> {
  const url = `${BASE_URL}/${endpoint}`;
  const headers = buildHeaders(opts?.sessionId);

  log(`POST ${url}`, { body });

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const status = res.status;
  const text = await res.text();

  log(`Response ${status} from ${endpoint}`, {
    statusCode: status,
    bodyLength: text.length,
  });

  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    if (!res.ok) {
      log(`Error response body (non-JSON):`, text.slice(0, 2000));
      throw new Error(`UC API error: ${status} ${res.statusText} - ${text.slice(0, 500)}`);
    }
    log(`Failed to parse JSON response`, text.slice(0, 500));
    throw new Error(`Failed to parse UC API response as JSON`);
  }

  // UC returns 200/500 with isError in body - always parse and return
  const any = parsed as Record<string, unknown>;
  if (any.isError) {
    log(`UC API returned isError=true from ${endpoint}`, parsed);
  } else {
    log(`Parsed response from ${endpoint}`, parsed);
  }

  if (!res.ok && !any.isError) {
    log(`HTTP error without isError flag`, text.slice(0, 2000));
    throw new Error(`UC API error: ${status} ${res.statusText}`);
  }

  // Write response to file for proof and debugging
  try {
    const fs = await import("fs");
    const safeEndpoint = endpoint.replace(/[^a-zA-Z0-9]/g, "_");
    const filename = `debug_dumps/${Date.now()}_${safeEndpoint}.json`;
    await fs.promises.writeFile(filename, JSON.stringify(parsed, null, 2));
    log(`Debug: Response saved to ${filename}`);
  } catch (e) {
    log("Debug: Failed to save response dump", e);
  }

  return parsed;
}
