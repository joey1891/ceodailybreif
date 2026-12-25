begin;

alter table public.articles
  add column if not exists published_at timestamptz,
  add column if not exists image_alt text,
  add column if not exists image_caption text,
  add column if not exists seo_description text,
  add column if not exists author_url text;

-- Historically only created_at was available. Preserve that fallback for
-- already public articles; do not make the archive look newly published.
update public.articles
set published_at = created_at
where is_published is true and published_at is null;

create or replace function public.set_article_first_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.published_at is not null then
      new.published_at := old.published_at;
    elsif new.is_published is true then
      new.published_at := now();
    else
      new.published_at := null;
    end if;
  elsif new.is_published is true then
    new.published_at := now();
  else
    new.published_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists articles_first_publication on public.articles;
create trigger articles_first_publication
before insert or update of is_published, published_at on public.articles
for each row execute function public.set_article_first_published_at();

create index if not exists articles_publication_order_idx
on public.articles (published_at desc, id desc) where is_published is true;

commit;
