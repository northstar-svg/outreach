// TEMPORARY diagnostic route — not part of the plan, not TDD-covered.
// Purpose: the deployed app's first real Loxo call (GET /jobs) was
// returning Loxo's branded marketing-site 404 HTML instead of a JSON API
// response, meaning the request isn't reaching Loxo's API surface at all
// under our assumed https://app.loxo.co/api/{agency_slug}/... base URL.
// This sandbox's network cannot reach app.loxo.co to test candidates
// directly, and Loxo's account settings page shows no example request —
// so this route runs the same probe from inside the already-deployed
// Vercel function (which has real internet access) using the caller's own
// stored credentials, and reports back which base URL actually resolves
// to a real API response instead of the web app's catch-all page.
//
// Delete this route (and its call site in dashboard/page.tsx) once the
// real base URL is confirmed and client.ts is fixed properly with tests.
export const dynamic = "force-dynamic";

interface ProbeResult {
  label: string;
  url: string;
  status: number | null;
  contentType: string | null;
  bodySnippet: string;
  error?: string;
}

async function probe(label: string, url: string, apiKey: string): Promise<ProbeResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const contentType = response.headers.get("content-type");
    const body = await response.text();
    return {
      label,
      url,
      status: response.status,
      contentType,
      bodySnippet: body.slice(0, 200),
    };
  } catch (error) {
    return {
      label,
      url,
      status: null,
      contentType: null,
      bodySnippet: "",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function GET(request: Request) {
  const apiKey = request.headers.get("X-Loxo-Api-Key");
  const agencySlug = request.headers.get("X-Loxo-Agency-Slug");
  if (!apiKey?.trim() || !agencySlug?.trim()) {
    return Response.json(
      { error: "Connect your Loxo account first" },
      { status: 400 }
    );
  }

  const slug = encodeURIComponent(agencySlug);
  const candidates: Array<{ label: string; url: string }> = [
    { label: "app.loxo.co/api/{slug}/jobs (current)", url: `https://app.loxo.co/api/${slug}/jobs` },
    { label: "api.loxo.co/api/{slug}/jobs", url: `https://api.loxo.co/api/${slug}/jobs` },
    { label: "app.loxo.co/api/{slug}/jobs.json", url: `https://app.loxo.co/api/${slug}/jobs.json` },
    { label: "app.loxo.co/api/{slug}/jobs?format=json", url: `https://app.loxo.co/api/${slug}/jobs?format=json` },
  ];

  const results = await Promise.all(
    candidates.map((c) => probe(c.label, c.url, apiKey))
  );

  return Response.json({ agencySlug, results });
}
