/**
 * Resolve a relative URL against a base URL and normalize the path
 * by removing . and .. segments using URL.href.
 */
export function resolveUrl(url: string, baseUrl: string): string {
  if (url.startsWith('//')) {
    return `https:${url}`;
  }

  try {
    return new URL(url, baseUrl).href;
  } catch {
    return url;
  }
}
