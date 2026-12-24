export const SERVICE_UNAVAILABLE = 'The garden service is not available right now. Please try again in a moment.';

export async function readJson<T>(response: Response): Promise<T | null> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function unavailableMessage(response: Response, fallback: string): string {
  if (response.status === 404) return 'The garden service is not available at this address yet. Please try again in a moment.';
  if (response.status >= 500) return 'The garden is resting for a moment. Please try again shortly.';
  if (response.status === 401 || response.status === 403) return fallback;
  return response.ok ? 'The garden returned an unexpected response. Please try again.' : fallback;
}
