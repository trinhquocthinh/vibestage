const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const GLOBAL_UNICAST_IPV6_PATTERN = /^[23][0-9a-f]{3}:/;
const SPECIAL_IPV6_IN_2000_PATTERN = /^2001:(?:0?:|2:0?:|db8:)/;
const LATIN_SCRIPT_PATTERN = /\p{Script=Latin}/u;
const CYRILLIC_OR_GREEK_PATTERN = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
const NUMERIC_TLD_PATTERN = /^\d+$/;

const HOST_CONFUSABLES: Readonly<Record<string, string>> = {
  '\u0430': 'a',
  '\u0435': 'e',
  '\u0456': 'i',
  '\u043e': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0455': 's',
  '\u0443': 'y',
  '\u0445': 'x',
  '\u0458': 'j',
  '\u0501': 'd',
  '\u0261': 'g',
  '\u04bb': 'h',
  '\u04cf': 'l',
  '\u0578': 'n',
  '\u03bd': 'v',
  '\u03b1': 'a',
  '\u03b5': 'e',
  '\u03bf': 'o',
  '\u03c1': 'p',
  '\u03c4': 't',
  '\u03b9': 'i',
  '\u03ba': 'k',
  '\u2024': '.',
  '\u3002': '.',
  '\uff0e': '.',
  '\uff61': '.',
};

export function isBlockedDomain(hostname: string, blockedDomains: ReadonlySet<string>): boolean {
  for (const domain of blockedDomains) {
    if (hostname === domain || hostname.endsWith(`.${domain}`)) {
      return true;
    }
  }
  return false;
}

export function isReservedLocalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  );
}

function isDisallowedIpv4(hostname: string): boolean {
  const match = IPV4_PATTERN.exec(hostname);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

// Chỉ chấp nhận IPv6 Global Unicast công khai (2000::/3), chặn các dải đặc biệt (6to4, Teredo, Doc, Benchmarking).
function isDisallowedIpv6(bracketedHost: string): boolean {
  const ipv6 = bracketedHost.slice(1, -1).toLowerCase();
  if (!GLOBAL_UNICAST_IPV6_PATTERN.test(ipv6)) return true;
  if (ipv6.startsWith('2002:') || SPECIAL_IPV6_IN_2000_PATTERN.test(ipv6)) return true;
  return false;
}

function foldHostConfusables(rawHost: string): string {
  const folded = rawHost
    .normalize('NFKC')
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();
  let result = '';
  for (const ch of folded) {
    result += HOST_CONFUSABLES[ch] ?? ch;
  }
  return result;
}

function hasSuspiciousIdnHomoglyph(rawHost: string, blockedDomains: ReadonlySet<string>): boolean {
  const rawLabels = rawHost.split(/[.\u3002\uff0e\uff61]/);
  for (const label of rawLabels) {
    if (LATIN_SCRIPT_PATTERN.test(label) && CYRILLIC_OR_GREEK_PATTERN.test(label)) {
      return true;
    }
  }
  const folded = foldHostConfusables(rawHost);
  if (folded.endsWith('.')) return true;
  return isReservedLocalHost(folded) || isBlockedDomain(folded, blockedDomains);
}

// Kiểm tra toàn diện hostname cho liên kết HTTPS (IPv4/IPv6 RFC 6890, trailing dot, TLD số, homoglyph IDN, blocklist).
export function isDisallowedHttpsHost(
  rawHost: string,
  parsedHostname: string,
  blockedDomains: ReadonlySet<string>,
): boolean {
  const lowerParsed = parsedHostname.toLowerCase();
  if (
    rawHost.length === 0 ||
    rawHost.endsWith('.') ||
    lowerParsed.length === 0 ||
    lowerParsed.endsWith('.')
  ) {
    return true;
  }
  if (lowerParsed.startsWith('[') && lowerParsed.endsWith(']')) {
    return isDisallowedIpv6(lowerParsed);
  }
  if (IPV4_PATTERN.test(lowerParsed)) {
    if (rawHost.toLowerCase() !== lowerParsed) return true;
    return isDisallowedIpv4(lowerParsed);
  }
  if (lowerParsed.startsWith('.') || lowerParsed.includes('..') || !lowerParsed.includes('.')) {
    return true;
  }
  const tld = lowerParsed.slice(lowerParsed.lastIndexOf('.') + 1);
  if (NUMERIC_TLD_PATTERN.test(tld)) return true;
  if (isReservedLocalHost(lowerParsed) || isBlockedDomain(lowerParsed, blockedDomains)) return true;
  return hasSuspiciousIdnHomoglyph(rawHost, blockedDomains);
}
