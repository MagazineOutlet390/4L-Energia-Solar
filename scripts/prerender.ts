import fs from "fs";
import path from "path";
import { getAllRoutesMetadata, SITE_URL } from "../src/data/seoMetadata";
import { render } from "../src/entry-server";

const DIST_DIR = path.resolve(process.cwd(), "dist");
const BASE_URL = SITE_URL;

async function runPrerender() {
  console.log("🚀 Iniciando SSG completo com React 19 (renderToString) e geração de sitemap...");

  if (!fs.existsSync(DIST_DIR)) {
    console.error("❌ O diretório dist não existe. Execute o build do Vite primeiro!");
    process.exit(1);
  }

  const templatePath = path.join(DIST_DIR, "index.html");
  if (!fs.existsSync(templatePath)) {
    console.error("❌ dist/index.html não encontrado!");
    process.exit(1);
  }

  const baseHtml = fs.readFileSync(templatePath, "utf-8");
  const allRoutes = getAllRoutesMetadata();

  console.log(`📋 Total de rotas indexáveis para SSG: ${allRoutes.length}`);

  // Pré-renderiza cada rota com a árvore React real dentro de <div id="root">
  for (const r of allRoutes) {
    let pageHtml = baseHtml;

    // 1. Language pt-BR
    pageHtml = pageHtml.replace(/<html(\s+[^>]*)?>/i, '<html lang="pt-BR">');

    // 2. Title
    pageHtml = pageHtml.replace(
      /<title>.*?<\/title>/i,
      `<title>${r.title}</title>`
    );

    // 3. Robots & Meta Description
    pageHtml = pageHtml.replace(/<meta\s+name="robots"\s+content=".*?"\s*\/?>\n?/gi, "");
    const robotsDirective = r.robots || "index, follow";
    pageHtml = pageHtml.replace("</head>", `  <meta name="robots" content="${robotsDirective}" />\n</head>`);

    if (pageHtml.includes('name="description"')) {
      pageHtml = pageHtml.replace(
        /<meta\s+name="description"\s+content=".*?"\s*\/?>/i,
        `<meta name="description" content="${r.description}" />`
      );
    } else {
      pageHtml = pageHtml.replace("</head>", `  <meta name="description" content="${r.description}" />\n</head>`);
    }

    // 4. Canonical Link
    const canonicalTag = `<link rel="canonical" href="${r.canonical}" />`;
    if (pageHtml.includes('rel="canonical"')) {
      pageHtml = pageHtml.replace(
        /<link\s+rel="canonical"\s+href=".*?"\s*\/?>/i,
        canonicalTag
      );
    } else {
      pageHtml = pageHtml.replace("</head>", `  ${canonicalTag}\n</head>`);
    }

    // 5. OpenGraph & Twitter Cards
    const ogTitle = r.ogTitle || r.title;
    const ogDescription = r.ogDescription || r.description;
    const ogImageAbsolute = r.ogImage.startsWith("http") ? r.ogImage : `${BASE_URL}${r.ogImage}`;
    const ogImageAlt = r.ogImageAlt || r.title;
    const ogType = r.ogType || "website";

    pageHtml = pageHtml.replace(/<meta\s+property="og:.*?"\s+content=".*?"\s*\/?>\n?/gi, "");
    pageHtml = pageHtml.replace(/<meta\s+name="twitter:.*?"\s+content=".*?"\s*\/?>\n?/gi, "");

    const ogAndTwitterTags = `  <meta property="og:site_name" content="4L Energia Solar" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:type" content="${ogType}" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${ogDescription}" />
  <meta property="og:url" content="${r.canonical}" />
  <meta property="og:image" content="${ogImageAbsolute}" />
  <meta property="og:image:alt" content="${ogImageAlt}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="${r.twitterCard || "summary_large_image"}" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${ogDescription}" />
  <meta name="twitter:image" content="${ogImageAbsolute}" />
  <meta name="twitter:image:alt" content="${ogImageAlt}" />`;

    pageHtml = pageHtml.replace("</head>", `${ogAndTwitterTags}\n</head>`);

    // 6. JSON-LD Structured Data (apenas 1 bloco no HTML inicial)
    pageHtml = pageHtml.replace(/<script\s+type="application\/ld\+json"[^>]*>.*?<\/script>\n?/gi, "");
    if (r.jsonLd) {
      const items = Array.isArray(r.jsonLd) ? r.jsonLd : [r.jsonLd];
      const jsonLdTags = items
        .map(
          (item) =>
            `  <script type="application/ld+json" data-schema="prerendered">${JSON.stringify(
              item
            )}</script>`
        )
        .join("\n");
      pageHtml = pageHtml.replace("</head>", () => `${jsonLdTags}\n</head>`);
    }

    // 7. Renderização SSG real dos componentes React em HTML estático dentro de <div id="root">
    const appHtml = render(r.path);
    if (!appHtml || !appHtml.includes("<main")) {
      throw new Error(`SSG render retornou HTML inválido ou vazio para a rota ${r.path}`);
    }

    pageHtml = pageHtml.replace(
      '<div id="root"></div>',
      () => `<div id="root">${appHtml}</div>`
    );

    // 8. Gravação física do arquivo no diretório correspondente
    if (r.path === "/") {
      fs.writeFileSync(path.join(DIST_DIR, "index.html"), pageHtml, "utf-8");
      console.log(`✅ SSG gerado: / -> dist/index.html (${Buffer.byteLength(appHtml, "utf-8")} bytes em #root)`);
    } else {
      const cleanPath = r.path.startsWith("/") ? r.path.slice(1) : r.path;
      const targetDir = path.join(DIST_DIR, cleanPath);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, "index.html"), pageHtml, "utf-8");
      console.log(`✅ SSG gerado: ${r.path} -> dist/${cleanPath}/index.html (${Buffer.byteLength(appHtml, "utf-8")} bytes em #root)`);
    }
  }

  // 9. SSG da página 404 estática (noindex, nofollow, sem canonical)
  let notFoundHtml = baseHtml;
  notFoundHtml = notFoundHtml.replace(/<html(\s+[^>]*)?>/i, '<html lang="pt-BR">');
  notFoundHtml = notFoundHtml.replace(
    /<title>.*?<\/title>/i,
    "<title>Página Não Encontrada (404) | 4L Energia Solar</title>"
  );
  notFoundHtml = notFoundHtml.replace(/<meta\s+name="robots"\s+content=".*?"\s*\/?>\n?/gi, "");
  notFoundHtml = notFoundHtml.replace(
    /<meta\s+name="description"\s+content=".*?"\s*\/?>/i,
    '<meta name="description" content="A página solicitada não foi encontrada no portal da 4L Energia Solar. Retorne ao início para explorar nossos projetos, cidades e artigos técnicos." />'
  );
  notFoundHtml = notFoundHtml.replace(/<link\s+rel="canonical"\s+href=".*?"\s*\/?>\n?/gi, "");
  notFoundHtml = notFoundHtml.replace(/<meta\s+property="og:.*?"\s+content=".*?"\s*\/?>\n?/gi, "");
  notFoundHtml = notFoundHtml.replace(/<meta\s+name="twitter:.*?"\s+content=".*?"\s*\/?>\n?/gi, "");
  notFoundHtml = notFoundHtml.replace("</head>", '  <meta name="robots" content="noindex, nofollow" />\n</head>');

  const notFoundBodyHtml = render("/__not-found-404__");
  notFoundHtml = notFoundHtml.replace(
    '<div id="root"></div>',
    () => `<div id="root">${notFoundBodyHtml}</div>`
  );
  fs.writeFileSync(path.join(DIST_DIR, "404.html"), notFoundHtml, "utf-8");
  console.log("✅ SSG gerado: 404 -> dist/404.html (noindex, nofollow)");

  // 10. Geração do Sitemap.xml completo e canônico (apenas 17 rotas indexáveis)
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allRoutes
  .map(
    (r) => `  <url>
    <loc>${r.canonical}</loc>
    <lastmod>${r.lastmod || "2026-11-12"}</lastmod>
    <changefreq>${r.changeFreq}</changefreq>
    <priority>${r.priority.toFixed(1)}</priority>
  </url>`
  )
  .join("\n")}
</urlset>`;

  fs.writeFileSync(path.join(DIST_DIR, "sitemap.xml"), sitemapXml, "utf-8");
  const publicDir = path.resolve(process.cwd(), "public");
  fs.writeFileSync(path.join(publicDir, "sitemap.xml"), sitemapXml, "utf-8");
  console.log(`✅ sitemap.xml gerado com sucesso com ${allRoutes.length} URLs canônicas!`);
  console.log("🎉 SSG completo e auditoria estática de metadados concluídos!");
}

runPrerender().catch((err) => {
  console.error("❌ Falha na geração SSG:", err);
  process.exit(1);
});
