import test from "node:test";
import assert from "node:assert/strict";

import {
  inspectTrustedRequestOrigin,
  isTrustedRequestOrigin
} from "../src/security/origin.js";

const expected =
  "https://nara.example.test";

test(
  "origin enforcement allows exact same origin and same-origin referer",
  () => {
    assert.equal(
      isTrustedRequestOrigin(
        {
          origin:
            expected,
          secFetchSite:
            "same-origin"
        },
        expected,
        true
      ),
      true
    );

    assert.equal(
      isTrustedRequestOrigin(
        {
          referer:
            expected +
            "/workspace"
        },
        expected,
        true
      ),
      true
    );
  }
);

test(
  "origin enforcement rejects cross-site, sibling origin and missing evidence",
  () => {
    assert.equal(
      isTrustedRequestOrigin(
        {
          origin:
            expected,
          secFetchSite:
            "cross-site"
        },
        expected,
        true
      ),
      false
    );

    assert.equal(
      isTrustedRequestOrigin(
        {
          origin:
            "https://other.example.test"
        },
        expected,
        true
      ),
      false
    );

    assert.equal(
      isTrustedRequestOrigin(
        {},
        expected,
        true
      ),
      false
    );

    assert.equal(
      isTrustedRequestOrigin(
        {
          referer:
            "not a url"
        },
        expected,
        true
      ),
      false
    );
  }
);

test(
  "development mode does not enforce browser-origin evidence",
  () => {
    assert.equal(
      isTrustedRequestOrigin(
        {},
        expected,
        false
      ),
      true
    );
  }
);

test("development permits missing origin evidence but rejects explicit hostile evidence", () => {
  assert.equal(isTrustedRequestOrigin({origin: "https://attacker.example.invalid"}, expected, false), false);
  assert.equal(isTrustedRequestOrigin({origin: expected, secFetchSite: "cross-site"}, expected, false), false);
  assert.equal(isTrustedRequestOrigin({referer: "https://attacker.example.invalid/path"}, expected, false), false);
  assert.equal(isTrustedRequestOrigin({origin: expected}, expected, false), true);
});

test("configured trailing slash is normalized before matching browser origin evidence", () => {
  const configuredOrigin = expected + "/";

  assert.equal(
    isTrustedRequestOrigin({ origin: expected, secFetchSite: "same-origin" }, configuredOrigin, true),
    true
  );
  assert.equal(
    isTrustedRequestOrigin({ referer: expected + "/ownernara/login" }, configuredOrigin, true),
    true
  );
  assert.equal(
    isTrustedRequestOrigin({ origin: "https://other.example.test" }, configuredOrigin, true),
    false
  );
});

test("origin diagnostics explain browser rejection without retaining sensitive URL data", () => {
  const crossSite = inspectTrustedRequestOrigin(
    {
      origin: expected,
      referer: expected + "/ownernara/login?return_to=private",
      secFetchSite: " Cross-Site "
    },
    expected,
    true
  );
  assert.deepEqual(crossSite, {
    trusted: false,
    reason: "cross-site",
    requestOrigin: expected,
    refererOrigin: expected,
    secFetchSite: "cross-site"
  });

  const mismatch = inspectTrustedRequestOrigin(
    {
      origin: "https://attacker.example.invalid",
      referer: "https://attacker.example.invalid/form?secret=value"
    },
    expected,
    false
  );
  assert.equal(mismatch.trusted, false);
  assert.equal(mismatch.reason, "origin-mismatch");
  assert.equal(mismatch.requestOrigin, "https://attacker.example.invalid");
  assert.equal(mismatch.refererOrigin, "https://attacker.example.invalid");

  const malformed = inspectTrustedRequestOrigin(
    { origin: "null" },
    expected,
    false
  );
  assert.equal(malformed.trusted, false);
  assert.equal(malformed.reason, "origin-mismatch");
  assert.equal(malformed.requestOrigin, null);

  const formatMismatch = inspectTrustedRequestOrigin(
    { origin: expected + "/" },
    expected,
    false
  );
  assert.equal(formatMismatch.trusted, false);
  assert.equal(formatMismatch.reason, "origin-format-mismatch");
  assert.equal(formatMismatch.requestOrigin, expected);

  const missingInDevelopment = inspectTrustedRequestOrigin({}, expected, false);
  assert.equal(missingInDevelopment.trusted, true);
  assert.equal(missingInDevelopment.reason, "missing-origin-evidence-allowed");

  const missingInProduction = inspectTrustedRequestOrigin({}, expected, true);
  assert.equal(missingInProduction.trusted, false);
  assert.equal(missingInProduction.reason, "missing-origin-evidence");

  assert.doesNotMatch(
    JSON.stringify([crossSite, mismatch, malformed, formatMismatch]),
    /private|secret=value|return_to/
  );
});
