export interface VisitorActivityRow {
  id: number;
  userId?: number | null;
  sessionId: string;
  action: string;
  path: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  deviceType?: string | null;
  screenResolution?: string | null;
  language?: string | null;
  timezone?: string | null;
  referrer?: string | null;
  createdAt: string | Date;
  user?: { id: number; name?: string; email?: string } | null;
}

const VISIT_GAP_MS = 30 * 60_000; // Standard 30-minute web analytics session window

export interface VisitorAnalyticsResult {
  summary: {
    totalVisitors: number;      // Total traffic interactions / page views
    uniqueVisitors: number;     // Distinct persistent sessionIds
    websiteVisits: number;      // Distinct visits (sessionId + 30-min inactivity gap)
    totalPageViews: number;     // Total page views
    loggedInVisitors: number;   // Unique logged-in users
    guestVisitors: number;      // Unique anonymous visitors
    avgPagesPerVisit: number;
  };
  timeline: Array<{
    bucketKey: string;
    label: string;
    pageViews: number;
    uniqueVisitors: number;
    websiteVisits: number;
  }>;
  topPages: Array<{
    path: string;
    views: number;
    uniqueVisitors: number;
  }>;
  devices: Array<{
    name: string;
    value: number;
    uniqueVisitors: number;
  }>;
  topReferrers: Array<{
    source: string;
    visits: number;
  }>;
  recentVisits: Array<{
    id: number;
    sessionId: string;
    visitorLabel: string;
    isRegisteredUser: boolean;
    path: string;
    deviceType: string;
    ipAddress: string;
    referrer: string;
    createdAt: string;
  }>;
}

function normalizeReferrerSource(rawRef?: string | null): string {
  const val = String(rawRef || '').trim();
  if (!val) return 'Direct / Bookmark';
  try {
    const parsed = new URL(val);
    if (parsed.hostname.includes('dosebox.in') || parsed.hostname === 'localhost') {
      return 'Internal Navigation';
    }
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return val.slice(0, 40) || 'Direct / Bookmark';
  }
}

function formatDateBucket(d: Date, hourly: boolean): { key: string; label: string } {
  if (hourly) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    return {
      key: `${yyyy}-${mm}-${dd} ${hh}:00`,
      label: `${hh}:00`,
    };
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}-${dd}`,
    label: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
  };
}

/**
 * Aggregates raw storefront page_view activity rows into unique visitors,
 * website visits (30-min session windows), page views, timeline series, devices, and top pages.
 */
export function computeVisitorAnalytics(
  rawEvents: VisitorActivityRow[],
  options?: { hourly?: boolean }
): VisitorAnalyticsResult {
  // Exclude dashboard internal paths if any leaked before TrackingProvider exclusion
  const events = rawEvents
    .filter((ev) => !String(ev.path || '').startsWith('/dashboard'))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const uniqueSessions = new Set<string>();
  const loggedInUsers = new Set<number>();
  const loggedInSessions = new Set<string>();

  const lastHitBySession = new Map<string, number>();
  let totalVisits = 0;

  const bucketMap = new Map<
    string,
    {
      bucketKey: string;
      label: string;
      pageViews: number;
      sessions: Set<string>;
      websiteVisits: number;
    }
  >();

  const pageStats = new Map<string, { path: string; views: number; sessions: Set<string> }>();
  const deviceStats = new Map<string, { name: string; value: number; sessions: Set<string> }>();
  const referrerCounts = new Map<string, number>();

  for (const ev of events) {
    const sid = ev.sessionId || `anon-${ev.id}`;
    const ts = new Date(ev.createdAt).getTime();
    if (Number.isNaN(ts)) continue;

    uniqueSessions.add(sid);
    if (ev.userId) {
      loggedInUsers.add(Number(ev.userId));
      loggedInSessions.add(sid);
    }

    const prevTs = lastHitBySession.get(sid);
    const isNewVisit = prevTs === undefined || ts - prevTs > VISIT_GAP_MS;
    if (isNewVisit) {
      totalVisits += 1;
    }
    lastHitBySession.set(sid, ts);

    // Timeline bucket
    const { key, label } = formatDateBucket(new Date(ts), Boolean(options?.hourly));
    const bucket = bucketMap.get(key) || {
      bucketKey: key,
      label,
      pageViews: 0,
      sessions: new Set<string>(),
      websiteVisits: 0,
    };
    bucket.pageViews += 1;
    bucket.sessions.add(sid);
    if (isNewVisit) {
      bucket.websiteVisits += 1;
    }
    bucketMap.set(key, bucket);

    // Page stats
    const cleanPath = (ev.path || '/').split('?')[0] || '/';
    const pEntry = pageStats.get(cleanPath) || {
      path: cleanPath,
      views: 0,
      sessions: new Set<string>(),
    };
    pEntry.views += 1;
    pEntry.sessions.add(sid);
    pageStats.set(cleanPath, pEntry);

    // Device stats
    const dev = ev.deviceType || 'Desktop';
    const dEntry = deviceStats.get(dev) || {
      name: dev,
      value: 0,
      sessions: new Set<string>(),
    };
    dEntry.value += 1;
    dEntry.sessions.add(sid);
    deviceStats.set(dev, dEntry);

    // Referrers (count per new visit so internal clicks don't dominate)
    if (isNewVisit) {
      const refSource = normalizeReferrerSource(ev.referrer);
      referrerCounts.set(refSource, (referrerCounts.get(refSource) || 0) + 1);
    }
  }

  const timeline = Array.from(bucketMap.values())
    .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey))
    .map((b) => ({
      bucketKey: b.bucketKey,
      label: b.label,
      pageViews: b.pageViews,
      uniqueVisitors: b.sessions.size,
      websiteVisits: b.websiteVisits,
    }));

  const topPages = Array.from(pageStats.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 12)
    .map((p) => ({
      path: p.path,
      views: p.views,
      uniqueVisitors: p.sessions.size,
    }));

  const devices = Array.from(deviceStats.values())
    .sort((a, b) => b.value - a.value)
    .map((d) => ({
      name: d.name,
      value: d.value,
      uniqueVisitors: d.sessions.size,
    }));

  const topReferrers = Array.from(referrerCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([source, visits]) => ({ source, visits }));

  const recentVisits = [...events]
    .reverse()
    .slice(0, 50)
    .map((ev) => ({
      id: ev.id,
      sessionId: ev.sessionId,
      visitorLabel: ev.user?.name
        ? `${ev.user.name}${ev.user.email ? ` (${ev.user.email})` : ''}`
        : `Guest (${String(ev.sessionId || '').slice(0, 8)})`,
      isRegisteredUser: Boolean(ev.userId),
      path: ev.path,
      deviceType: ev.deviceType || 'Desktop',
      ipAddress: ev.ipAddress || 'Unknown',
      referrer: normalizeReferrerSource(ev.referrer),
      createdAt: new Date(ev.createdAt).toISOString(),
    }));

  const uniqueVisitorsCount = uniqueSessions.size;
  const totalPageViewsCount = events.length;
  const guestVisitors = Math.max(0, uniqueVisitorsCount - loggedInSessions.size);

  return {
    summary: {
      totalVisitors: totalPageViewsCount,
      uniqueVisitors: uniqueVisitorsCount,
      websiteVisits: totalVisits,
      totalPageViews: totalPageViewsCount,
      loggedInVisitors: loggedInUsers.size,
      guestVisitors,
      avgPagesPerVisit:
        totalVisits > 0 ? Number((totalPageViewsCount / totalVisits).toFixed(2)) : 0,
    },
    timeline,
    topPages,
    devices,
    topReferrers,
    recentVisits,
  };
}
