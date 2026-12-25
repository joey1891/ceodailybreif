import { listVideos, playerUrl, watchPath } from '@/lib/editorial-videos';
import { SITE_URL, xmlSafe } from '@/lib/seo';

export function GET() {
  const videos = listVideos();
  if (!videos.length) return new Response('No editorial videos are published', { status: 404 });
  const rows = videos.map((video) => `<url><loc>${xmlSafe(SITE_URL + watchPath(video))}</loc><video:video>` +
    `<video:thumbnail_loc>${xmlSafe(video.thumbnailUrl)}</video:thumbnail_loc><video:title>${xmlSafe(video.title)}</video:title>` +
    `<video:description>${xmlSafe(video.description)}</video:description><video:player_loc>${xmlSafe(playerUrl(video))}</video:player_loc>` +
    `<video:publication_date>${xmlSafe(video.uploadDate)}</video:publication_date></video:video></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${rows.join('')}</urlset>`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
