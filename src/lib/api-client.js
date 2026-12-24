export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch(url, { json, headers, ...options } = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : options.body,
  });

  const result = await response.json().catch(() => null);

  if (response.status === 401) {
    if (typeof window !== "undefined") window.location.assign("/login");
    throw new ApiError("Sesi berakhir. Silakan login kembali.", 401);
  }

  if (!response.ok || result?.success === false) {
    throw new ApiError(
      result?.message || `Permintaan gagal (status ${response.status}).`,
      response.status
    );
  }

  return result ?? {};
}
