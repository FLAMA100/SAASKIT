import { env } from "@/env";

type OpenApiSpec = {
  paths: Record<
    string,
    Record<
      string,
      {
        summary?: string;
        description?: string;
        tags?: string[];
        responses: Record<string, { description: string }>;
      }
    >
  >;
  components: {
    securitySchemes: Record<string, { type: string; scheme?: string; in?: string; name?: string }>;
  };
};

const METHOD_COLORS: Record<string, string> = {
  get: "bg-blue-500/15 text-blue-500 border-blue-500/30",
  post: "bg-success/15 text-success border-success/30",
  put: "bg-warning/15 text-warning border-warning/30",
  patch: "bg-warning/15 text-warning border-warning/30",
  delete: "bg-destructive/15 text-destructive border-destructive/30",
};

/**
 * Server-rendered API documentation from the OpenAPI spec.
 *
 * Fetched at request time, parsed in a server component, rendered as
 * semantic HTML. No client-side JS needed — works with JS disabled, search
 * engines index it, no third-party CDN dependency.
 */
export async function ApiDocs() {
  const baseUrl = env.NEXT_PUBLIC_APP_URL;
  let spec: OpenApiSpec;

  try {
    const res = await fetch(`${baseUrl}/api/v1/openapi.json`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) throw new Error(`spec fetch failed: ${res.status}`);
    spec = (await res.json()) as OpenApiSpec;
  } catch {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-muted-foreground">
        Could not load the API specification. Try the{" "}
        <a href="/api/v1/openapi.json" className="text-primary hover:underline">
          raw OpenAPI document
        </a>
        .
      </div>
    );
  }

  const byTag = new Map<
    string,
    Array<{ path: string; method: string; op: OpenApiSpec["paths"][string][string] }>
  >();
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      const tag = op.tags?.[0] ?? "Other";
      if (!byTag.has(tag)) byTag.set(tag, []);
      byTag.get(tag)?.push({ path, method, op });
    }
  }

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h2 className="text-xl font-display font-bold tracking-tight">Authentication</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Object.entries(spec.components.securitySchemes).map(([name, scheme]) => (
            <div key={name} className="rounded-lg border border-border bg-card p-4 space-y-1">
              <p className="text-sm font-semibold">{name}</p>
              <p className="text-xs text-muted-foreground">
                {scheme.type === "http" && `HTTP ${scheme.scheme}`}
                {scheme.type === "apiKey" && `${scheme.in} header: ${scheme.name}`}
              </p>
            </div>
          ))}
        </div>
      </section>

      {[...byTag.entries()].map(([tag, ops]) => (
        <section key={tag} className="space-y-3">
          <h2 className="text-xl font-display font-bold tracking-tight">{tag}</h2>
          <div className="space-y-3">
            {ops.map(({ path, method, op }) => (
              <article
                key={`${method}-${path}`}
                className="rounded-lg border border-border bg-card p-4 space-y-3"
              >
                <header className="flex items-center gap-3 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${METHOD_COLORS[method] ?? "bg-muted text-muted-foreground"}`}
                  >
                    {method}
                  </span>
                  <code className="text-sm font-mono font-medium">{path}</code>
                </header>

                {op.summary && <p className="text-sm font-medium">{op.summary}</p>}
                {op.description && (
                  <p className="text-sm text-muted-foreground leading-relaxed">{op.description}</p>
                )}

                <div className="space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Responses
                  </p>
                  <ul className="space-y-1">
                    {Object.entries(op.responses).map(([code, response]) => (
                      <li key={code} className="flex items-baseline gap-3 text-xs">
                        <code
                          className={`font-mono font-semibold ${
                            code.startsWith("2")
                              ? "text-success"
                              : code.startsWith("4")
                                ? "text-warning"
                                : "text-destructive"
                          }`}
                        >
                          {code}
                        </code>
                        <span className="text-muted-foreground">{response.description}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
