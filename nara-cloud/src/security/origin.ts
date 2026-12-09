export interface RequestOriginHeaders {
  origin?: string;
  referer?: string;
  secFetchSite?: string;
}

export type RequestOriginFailureReason =
  | "cross-site"
  | "origin-mismatch"
  | "origin-format-mismatch"
  | "referer-mismatch"
  | "invalid-referer"
  | "missing-origin-evidence"
  | "missing-origin-evidence-allowed";

export interface RequestOriginDecision {
  trusted: boolean;
  reason: RequestOriginFailureReason | "trusted-origin" | "trusted-referer";
  requestOrigin: string | null;
  refererOrigin: string | null;
  secFetchSite: string | null;
}

function parseOrigin(value: string | undefined): string | null {
  if (!value) return null;

  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Evaluates a browser request's origin evidence without exposing URL paths,
 * query strings, cookies, or request bodies to diagnostic logs.
 *
 * The trust decision intentionally preserves strict Origin matching.
 */
export function inspectTrustedRequestOrigin(
  headers: RequestOriginHeaders,
  expectedOrigin: string,
  enforce: boolean
): RequestOriginDecision {
  const origin = headers.origin?.trim() || undefined;
  const referer = headers.referer?.trim() || undefined;
  const secFetchSite = headers.secFetchSite?.trim().toLowerCase() || null;
  const requestOrigin = parseOrigin(origin);
  const refererOrigin = parseOrigin(referer);
  // URL.origin removes the optional trailing slash accepted by env validation.
  // Compare browser evidence to the canonical origin, not the raw env string.
  const normalizedExpectedOrigin = parseOrigin(expectedOrigin) ?? "";

  if (secFetchSite === "cross-site") {
    return {
      trusted: false,
      reason: "cross-site",
      requestOrigin,
      refererOrigin,
      secFetchSite
    };
  }

  if (origin) {
    const trusted = origin === normalizedExpectedOrigin;

    return {
      trusted,
      reason: trusted
        ? "trusted-origin"
        : requestOrigin === normalizedExpectedOrigin
          ? "origin-format-mismatch"
          : "origin-mismatch",
      requestOrigin,
      refererOrigin,
      secFetchSite
    };
  }

  if (!referer) {
    return {
      trusted: !enforce,
      reason: enforce
        ? "missing-origin-evidence"
        : "missing-origin-evidence-allowed",
      requestOrigin,
      refererOrigin,
      secFetchSite
    };
  }

  if (!refererOrigin) {
    return {
      trusted: false,
      reason: "invalid-referer",
      requestOrigin,
      refererOrigin,
      secFetchSite
    };
  }

  const trusted = refererOrigin === normalizedExpectedOrigin;

  return {
    trusted,
    reason: trusted ? "trusted-referer" : "referer-mismatch",
    requestOrigin,
    refererOrigin,
    secFetchSite
  };
}

export function isTrustedRequestOrigin(
  headers: RequestOriginHeaders,
  expectedOrigin: string,
  enforce: boolean
): boolean {
  return inspectTrustedRequestOrigin(headers, expectedOrigin, enforce).trusted;
}
