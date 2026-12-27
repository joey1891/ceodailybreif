begin;

-- Existing article content and canonical language stay unchanged.
alter table public.articles
  add column if not exists source_language text not null default 'en'
    check (source_language = 'en'),
  add column if not exists url_slug text
    check (url_slug = '' or url_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column if not exists author_department text,
  add column if not exists author_email text,
  add column if not exists author_phone text,
  add column if not exists source_urls text[] not null default '{}'
    check (cardinality(source_urls) <= 12),
  add column if not exists ai_translated_languages text[] not null default '{}'
    check (ai_translated_languages <@ array['ko','ja','zh-CN','ru','mn','vi']::text[]);

comment on column public.articles.author_email is 'Public editorial contact: may be displayed on the article; do not enter private addresses.';
comment on column public.articles.author_phone is 'Public editorial contact: may be displayed on the article; do not enter private numbers.';

create index if not exists articles_section_publication_idx
  on public.articles (category, published_at desc, id desc) where is_published is true;

commit;
