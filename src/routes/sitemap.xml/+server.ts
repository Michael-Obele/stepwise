import { getTrackCatalog, listTracks } from "#lib/content/load.server";
import type { RequestHandler } from "./$types";

const STATIC_PAGES = [
  "/",
  "/lessons",
  "/about",
  "/lesson-types",
  "/setup",
  "/setup/run",
  "/setup/build",
  "/setup/help",
  "/dashboard",
];

const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export const GET: RequestHandler = async ({ url }) => {
  const origin = url.origin;
  const paths = [...STATIC_PAGES];
  for (const track of await listTracks()) {
    const catalog = await getTrackCatalog(track.id);
    paths.push("/" + track.id);
    for (const mod of catalog.modules) paths.push(`/${track.id}/${mod.id}`);
    for (const lesson of catalog.lessons) {
      paths.push(`/learn/${lesson.trackId}/${lesson.lessonId}`);
    }
    for (const concept of catalog.concepts) {
      paths.push(`/concepts/${concept.trackId}/${concept.conceptId}`);
    }
  }
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...new Set(paths)]
      .map((p) => `\t<url><loc>${esc(origin + p)}</loc></url>`)
      .join("\n") +
    "\n</urlset>\n";
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });
};
