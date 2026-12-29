// A small, readable classifier. It keeps only coarse categories: the raw user-agent string is never stored.
// (In production you might use a maintained library; check its license and maintenance first.)
export type DeviceKind = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown';

export interface ParsedUserAgent {
  browser: string;
  os: string;
  device: DeviceKind;
}

const BOT = /bot|crawl|spider|slurp|headless|curl\/|wget|python-requests|go-http-client|httpclient|facebookexternalhit|embedly|preview/i;

export function parseUserAgent(raw: string | undefined): ParsedUserAgent {
  const ua = (raw ?? '').slice(0, 512); // never process unbounded client input
  if (ua === '') return { browser: 'Other', os: 'Other', device: 'unknown' };

  let browser = 'Other';
  if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) browser = 'Safari';

  // Order matters: an iPhone's user agent also contains "Mac OS X", Android's contains "Linux".
  let os = 'Other';
  if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Linux|X11/.test(ua)) os = 'Linux';

  let device: DeviceKind = 'desktop';
  if (BOT.test(ua)) device = 'bot';
  else if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(ua)) device = 'mobile';

  return { browser, os, device };
}

// Only the host of the referring page: no path, no query string (those can contain personal data).
export function referrerHost(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return new URL(raw.slice(0, 2048)).hostname.toLowerCase().slice(0, 255);
  } catch {
    return '';
  }
}
