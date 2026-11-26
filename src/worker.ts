export interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

const CANONICAL_HOST = "4lenergiasolar.com.br";
const PRODUCTION_HOSTS = new Set([CANONICAL_HOST, `www.${CANONICAL_HOST}`]);

/**
 * Normaliza o pathname para o padrão canônico oficial do site:
 * - Página inicial sempre "/"
 * - Rotas internas sempre sem barra final (ex.: "/meus-projetos")
 * - Remove sufixos redundantes "/index.html" e "/index"
 * - Colapsa barras consecutivas ("//")
 */
export function normalizeCanonicalPathname(pathname: string): string {
  let clean = pathname.replace(/\/{2,}/g, "/");

  if (clean === "/index.html" || clean === "/index") {
    return "/";
  }

  if (clean.endsWith("/index.html")) {
    clean = clean.slice(0, -"/index.html".length) || "/";
  } else if (clean.endsWith("/index")) {
    clean = clean.slice(0, -"/index".length) || "/";
  }

  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.replace(/\/+$/, "") || "/";
  }

  return clean || "/";
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const hostname = url.hostname.toLowerCase();
    const isProdHost = PRODUCTION_HOSTS.has(hostname);

    const normalizedPath = normalizeCanonicalPathname(url.pathname);
    const needsHttps = isProdHost && url.protocol !== "https:";
    const needsApexHost = isProdHost && hostname !== CANONICAL_HOST;
    const needsPathNormalization = normalizedPath !== url.pathname;

    if (needsHttps || needsApexHost || needsPathNormalization) {
      const targetUrl = new URL(url.toString());

      if (isProdHost) {
        targetUrl.protocol = "https:";
        targetUrl.hostname = CANONICAL_HOST;
        targetUrl.port = "";
      }

      targetUrl.pathname = normalizedPath;

      const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;

      return new Response(null, {
        status,
        headers: {
          Location: targetUrl.toString(),
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
