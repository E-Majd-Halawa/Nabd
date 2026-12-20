import { HttpException, HttpStatus } from '@nestjs/common';
import { isIP } from 'node:net';

function reject(): never {
  throw new HttpException({ code: 'invalid_ai_base_url' }, HttpStatus.BAD_REQUEST);
}

function ipv4Parts(ip: string): number[] | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  return parts;
}

function parseIpv6(ip: string): number[] | null {
  let s = ip.toLowerCase();
  if (s.includes('%')) return null;
  const lastColon = s.lastIndexOf(':');
  if (lastColon === -1) return null;
  const tail = s.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = ipv4Parts(tail);
    if (!v4) return null;
    s =
      s.slice(0, lastColon + 1) +
      ((v4[0] << 8) | v4[1]).toString(16) +
      ':' +
      ((v4[2] << 8) | v4[3]).toString(16);
  }
  const sides = s.split('::');
  if (sides.length > 2) return null;
  const parseSide = (part: string): number[] | null => {
    if (part === '') return [];
    const out: number[] = [];
    for (const seg of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
      out.push(parseInt(seg, 16));
    }
    return out;
  };
  const left = parseSide(sides[0]);
  if (!left) return null;
  if (sides.length === 1) return left.length === 8 ? left : null;
  const right = parseSide(sides[1]);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/** True for loopback/private/link-local/reserved/multicast IPv4 and IPv6. */
export function isPrivateOrReservedIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const p = ipv4Parts(ip);
    if (!p) return true;
    const [a, b, c] = p;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // private
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
    if (a === 127) return true; // loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // private
    if (a === 192 && b === 0 && c === 0) return true; // reserved
    if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
    if (a === 192 && b === 168) return true; // private
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // multicast/reserved/broadcast
    return false;
  }
  if (kind === 6) {
    const groups = parseIpv6(ip);
    if (!groups) return true;
    const allZeroHead = groups.slice(0, 5).every((g) => g === 0);
    if (groups.every((g) => g === 0)) return true; // ::
    if (allZeroHead && groups[5] === 0 && groups[6] === 0 && groups[7] === 1) return true; // ::1
    if (allZeroHead && groups[5] === 0xffff) {
      const v4 = `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
      return isPrivateOrReservedIp(v4);
    }
    if (groups.slice(0, 6).every((g) => g === 0)) return true; // IPv4-compatible/unspecified
    if ((groups[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
    if ((groups[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
    if ((groups[0] & 0xffc0) === 0xfec0) return true; // site-local (deprecated)
    if ((groups[0] & 0xff00) === 0xff00) return true; // multicast
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true; // documentation
    if (groups[0] === 0x0064 && groups[1] === 0xff9b) return true; // NAT64
    return false;
  }
  return true;
}

function isForbiddenHostname(host: string): boolean {
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.intranet')
  ) {
    return true;
  }
  if (!host.includes('.')) return true; // no dotless internal hostnames
  const labels = host.split('.');
  if (labels.some((l) => l.length < 1 || l.length > 63 || !/^[a-z0-9-]+$/.test(l) || l.startsWith('-') || l.endsWith('-'))) {
    return true;
  }
  if (/^\d+$/.test(labels[labels.length - 1])) return true; // numeric TLD (odd IP forms)
  return false;
}

/**
 * Validate and normalize an admin-configured AI base URL.
 * Rules: absolute HTTPS URL, no credentials, no query/hash, no localhost/internal
 * hostnames, and no private/loopback/link-local/reserved IP literals.
 */
export function validateAiBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') reject();
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 255) reject();
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) reject();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    reject();
  }
  if (url.protocol !== 'https:') reject();
  if (url.username || url.password) reject();
  if (url.search || url.hash) reject();
  let host = url.hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host.endsWith('.')) host = host.replace(/\.+$/, '');
  if (!host) reject();
  const ipKind = isIP(host);
  if (ipKind) {
    if (isPrivateOrReservedIp(host)) reject();
  } else if (isForbiddenHostname(host)) {
    reject();
  }
  const normalized = url.pathname === '/' ? url.origin : url.origin + url.pathname.replace(/\/+$/, '');
  if (normalized.length > 255) reject();
  return normalized;
}
