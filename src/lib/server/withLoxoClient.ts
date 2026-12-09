import { createLoxoClient } from "../loxo/factory";
import { LoxoApiError, LoxoAuthError, type LoxoClient } from "../loxo/client";

// Thrown by a route handler to signal a specific HTTP status/body pair
// (bad request body, invalid batch size, unknown field, etc.) without each
// route re-implementing its own try/catch around LoxoAuthError/LoxoApiError.
export class RouteValidationError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "RouteValidationError";
    this.status = status;
  }
}

/**
 * Maps any error from a Loxo call to a safe, user-facing message — never
 * the raw `.message`/`.body` of a LoxoApiError/LoxoAuthError, which embeds
 * Loxo's own upstream response body verbatim. withLoxoClient's top-level
 * catch already does this for the response as a whole; routes that catch
 * per-item/per-batch failures inside their own loop (move-stage,
 * campaign-add) and put the message into a `failures[]` array returned to
 * the browser must use this too, or they re-leak the same raw body through
 * a different field (security-review finding).
 */
export function describeLoxoError(error: unknown): string {
  if (error instanceof LoxoAuthError) {
    return "Your Loxo key was rejected.";
  }
  if (error instanceof LoxoApiError) {
    return `Loxo request failed (status ${error.status}).`;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Every action/roles route needs the same three things: read the caller's
 * Loxo credentials from headers (400 if missing), build a client, run the
 * route's own logic, and map LoxoAuthError/LoxoApiError/RouteValidationError
 * to the right HTTP status — without ever leaking Loxo's raw response body
 * to the browser (Minor #15/Important #5 from the final review).
 */
export async function withLoxoClient(
  request: Request,
  handler: (client: LoxoClient) => Promise<unknown>
): Promise<Response> {
  const apiKey = request.headers.get("X-Loxo-Api-Key");
  const agencySlug = request.headers.get("X-Loxo-Agency-Slug");
  if (!apiKey?.trim() || !agencySlug?.trim()) {
    return Response.json(
      { error: "Connect your Loxo account first" },
      { status: 400 }
    );
  }

  const client = createLoxoClient(apiKey, agencySlug);

  try {
    const result = await handler(client);
    return Response.json(result as object);
  } catch (error) {
    if (error instanceof RouteValidationError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof LoxoAuthError) {
      return Response.json(
        { error: "Your Loxo key was rejected — please re-enter it" },
        { status: 401 }
      );
    }
    if (error instanceof LoxoApiError) {
      // No DB, no log aggregator — Vercel's Runtime Logs capture console
      // output, which is the only audit trail this app has for "a Loxo
      // call failed server-side" (as opposed to a validation error, which
      // is the caller's problem, not worth logging here).
      console.error("loxo_api_error", {
        status: error.status,
        url: error.url,
        message: error.message,
      });
      return Response.json(
        { error: `Loxo request failed (status ${error.status}). Please try again.` },
        { status: 502 }
      );
    }
    console.error("unexpected_route_error", {
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
