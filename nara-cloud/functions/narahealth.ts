/**
 * Minimal health handler for validating the Neon Functions deployment.
 *
 * It intentionally does not return database details, environment variables,
 * credentials, or account information. It is not a substitute for the
 * authenticated NARA application health checks.
 */
export default async function naraHealth(
  request: Request
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(
      JSON.stringify({ error: "METHOD_NOT_ALLOWED" }),
      {
        status: 405,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          allow: "GET, HEAD"
        }
      }
    );
  }

  const body = JSON.stringify({
    service: "nara-cloud-functions",
    status: "ok"
  });

  return new Response(request.method === "HEAD" ? null : body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
