export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api(path: string, options: RequestInit = {}) {
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({
    message: "The server could not complete this request. Please try again.",
  }));
  if (!response.ok)
    throw new ApiError(body.message ?? "Request failed", response.status);
  return body;
}
