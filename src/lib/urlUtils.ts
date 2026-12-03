/**
 * Safe URI Encoding and Decoding Utilities
 * Aggressively protects against "URIError: URI malformed" crashes across the application.
 */

/**
 * Safely decodes a URI string.
 * Catches any URIError or malformed percent-encoding and falls back gracefully.
 */
export function safeDecode(str: unknown): string {
  if (str === null || str === undefined) return '';
  const val = String(str);
  if (!val) return '';
  try {
    return decodeURIComponent(val);
  } catch {
    try {
      return decodeURI(val);
    } catch {
      return val;
    }
  }
}

/**
 * Safely cleans a string from lone surrogates that cause encodeURIComponent to throw URIError.
 */
function cleanSurrogates(str: string): string {
  if (typeof (str as any).toWellFormed === 'function') {
    return (str as any).toWellFormed();
  }
  // Replace lone high or low surrogates with replacement character
  return str.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    ''
  );
}

/**
 * Safely encodes a URI component.
 * Ensures lone surrogates or malformed Unicode codepoints do NOT throw URIError: URI malformed.
 */
export function safeEncode(str: unknown): string {
  if (str === null || str === undefined) return '';
  const val = String(str);
  if (!val) return '';
  try {
    const cleaned = cleanSurrogates(val);
    return encodeURIComponent(cleaned);
  } catch {
    try {
      return encodeURI(cleanSurrogates(val));
    } catch {
      // Last-resort fallback: strip non-ascii or return plain alphanumeric
      return val.replace(/[^a-zA-Z0-9-_.~]/g, '');
    }
  }
}

/**
 * Validates that an ID is not empty, 'undefined', 'null', or a garbage string.
 */
export function safeId(id: unknown): string | null {
  if (!id) return null;
  const str = String(id).trim();
  if (
    !str ||
    str === 'undefined' ||
    str === 'null' ||
    str === 'NaN' ||
    str === '[object Object]'
  ) {
    return null;
  }
  return str;
}

/**
 * Constructs a safe /profile route path.
 */
export function safeProfilePath(id: unknown): string {
  const valid = safeId(id);
  if (!valid) return '/profile';
  return `/profile/${safeEncode(valid)}`;
}

/**
 * Constructs a safe /chat route path.
 */
export function safeChatPath(id: unknown): string {
  const valid = safeId(id);
  if (!valid) return '/chat';
  return `/chat/${safeEncode(valid)}`;
}

/**
 * Validates and sanitizes a media URL or image source.
 */
export function safeMediaUrl(url: unknown): string {
  if (!url) return '';
  const str = String(url).trim();
  if (!str || str === 'undefined' || str === 'null') return '';
  if (str.startsWith('javascript:') || str.startsWith('vbscript:')) return '';
  return str;
}
