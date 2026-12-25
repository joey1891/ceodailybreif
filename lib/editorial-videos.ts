import entries from '@/content/editorial-videos.json';
import { publicHttpsUrl } from './seo';

export type EditorialVideo = {
  slug: string; title: string; description: string; youtubeId: string;
  thumbnailUrl: string; uploadDate: string; transcript?: string; relatedArticlePath?: string;
};

export function listVideos(): EditorialVideo[] {
  const slugs = new Set<string>();
  return (entries as unknown[]).map((raw) => {
    const video = raw as EditorialVideo;
    const thumbnailUrl = publicHttpsUrl(video?.thumbnailUrl);
    if (!video || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(video.slug) || !/^[a-z0-9_-]{11}$/i.test(video.youtubeId) ||
        typeof video.title !== 'string' || !video.title.trim() || typeof video.description !== 'string' || !video.description.trim() ||
        !thumbnailUrl || typeof video.uploadDate !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(video.uploadDate) ||
        !Number.isFinite(Date.parse(video.uploadDate)) || slugs.has(video.slug) ||
        (video.transcript !== undefined && typeof video.transcript !== 'string') ||
        (video.relatedArticlePath !== undefined && !/^\/article\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(video.relatedArticlePath))) {
      throw new Error('Invalid or duplicate editorial video entry. See SEO-DEPLOY.ko.md.');
    }
    slugs.add(video.slug);
    return { ...video, thumbnailUrl, uploadDate: new Date(video.uploadDate).toISOString() };
  }).filter((video) => Date.parse(video.uploadDate) <= Date.now())
    .sort((a, b) => b.uploadDate.localeCompare(a.uploadDate));
}

export const watchPath = (video: EditorialVideo) => `/videos/${video.slug}`;
export const playerUrl = (video: EditorialVideo) => `https://www.youtube.com/embed/${video.youtubeId}`;
