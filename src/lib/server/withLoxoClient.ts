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
      return Response.json(
        { error: `Loxo request failed (status ${error.status}). Please try again.` },
        { status: 502 }
      );
    }
    throw error;
  }
}
