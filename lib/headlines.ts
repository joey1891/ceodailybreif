export const FIRST_HEADLINE_SLOTS = ['SUB_1', 'SUB_2', 'SUB_3', 'SUB_4', 'SUB_5', 'SUB_6'] as const;
export const MORE_HEADLINE_SLOTS = ['SUB_7', 'SUB_8', 'SUB_9', 'SUB_10', 'SUB_11', 'SUB_12'] as const;
export const HEADLINE_SLOTS = ['MAIN_HERO', ...FIRST_HEADLINE_SLOTS, ...MORE_HEADLINE_SLOTS] as const;
export type HeadlinePosition = (typeof HEADLINE_SLOTS)[number];
export const HOME_CARD_COLUMNS = 'id, article_no, title, source_language, url_slug, category, image_url, created_at, published_at, updated_at, author_name';
export type StoryCursor = { publishedAt: string; id: string };
