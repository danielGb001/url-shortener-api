import { parseUserAgent, referrerHost } from './user-agent';

// What the redirect route knows about a visit. The IP address is deliberately not here.
export interface VisitInfo {
  userAgent: string | undefined;
  referer: string | undefined;
}

export interface ClickEvent {
  urlId: string;
  day: string; // UTC date, YYYY-MM-DD
  browser: string;
  os: string;
  device: string;
  referrerHost: string;
}

export function toClickEvent(urlId: string, visit: VisitInfo, now: Date = new Date()): ClickEvent {
  const ua = parseUserAgent(visit.userAgent);
  return {
    urlId,
    day: now.toISOString().slice(0, 10),
    browser: ua.browser,
    os: ua.os,
    device: ua.device,
    referrerHost: referrerHost(visit.referer),
  };
}
