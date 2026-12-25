'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { FIRST_HEADLINE_SLOTS, MORE_HEADLINE_SLOTS, HEADLINE_SLOTS, type HeadlinePosition } from '@/lib/headlines';
import { getDisplayText } from '@/lib/seo';

type Choice = { id: string; title: unknown; category: string };
type Selections = Partial<Record<HeadlinePosition, string>>;
const inputClass = 'w-full rounded border border-gray-300 bg-white p-3 text-sm';

export default function ManageHeadlinesPage() {
  const [articles, setArticles] = useState<Choice[]>([]);
  const [headlines, setHeadlines] = useState<Selections>({});
  const [saved, setSaved] = useState<Selections>({});
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      const current = await supabase.from('headlines').select('position, article_id').in('position', [...HEADLINE_SLOTS]);
      if (!active) return;
      if (current.error) { setMessage(`헤드라인을 불러오지 못했습니다: ${current.error.message}`); return; }

      const choices: Choice[] = [];
      const pageSize = 500;
      for (let offset = 0; active; offset += pageSize) {
        const { data, error } = await supabase.from('articles').select('id, title, category').eq('is_published', true)
          .order('published_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + pageSize - 1);
        if (!active) return;
        if (error) { setMessage(`발행 기사를 불러오지 못했습니다: ${error.message}`); return; }
        choices.push(...(data || []));
        if (!data || data.length < pageSize) break;
      }
      if (!active) return;
      const selections: Selections = {};
      for (const row of current.data || []) {
        if (row.article_id) selections[row.position as HeadlinePosition] = row.article_id;
      }
      setArticles(choices);
      setHeadlines(selections);
      setSaved(selections);
      setReady(true);
    }
    void load();
    return () => { active = false; };
  }, []);

  const dirty = HEADLINE_SLOTS.some((slot) => (headlines[slot] || '') !== (saved[slot] || ''));

  async function saveHeadlines() {
    if (!ready || saving || !dirty) return;
    const selected = Object.values(headlines).filter(Boolean);
    if (new Set(selected).size !== selected.length) { setMessage('같은 기사를 두 위치에 배치할 수 없습니다.'); return; }
    setSaving(true);
    setMessage('');
    const changes = HEADLINE_SLOTS.filter((slot) => (headlines[slot] || '') !== (saved[slot] || ''))
      .map((position) => ({ position, article_id: headlines[position] || null }));
    const { error } = await supabase.from('headlines').upsert(changes, { onConflict: 'position' });
    if (error) setMessage(`저장 실패: ${error.message}`);
    else { setSaved(headlines); setMessage('헤드라인을 저장했습니다. 공개 홈 반영에는 캐시 갱신이 필요할 수 있습니다.'); }
    setSaving(false);
  }

  function control(slot: HeadlinePosition, label: string) {
    const value = headlines[slot] || '';
    const unavailable = value && !articles.some((article) => article.id === value);
    return (
      <div key={slot} className="rounded border border-gray-200 bg-gray-50 p-4">
        <label htmlFor={slot} className="mb-2 block font-bold">{label}</label>
        <select id={slot} value={value} onChange={(event) => {
          const id = event.target.value;
          setHeadlines((previous) => ({ ...previous, [slot]: id }));
          setMessage('');
        }} className={inputClass}>
          <option value="">선택 안 함</option>
          {unavailable && <option value={value}>현재 배치: 발행 목록에 없는 기사</option>}
          {articles.map((article) => <option key={article.id} value={article.id}>[{article.category}] {getDisplayText(article.title)}</option>)}
        </select>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl rounded-lg border border-gray-200 bg-white p-4 shadow sm:p-8">
      <h1 className="mb-2 font-serif text-3xl font-bold">헤드라인 편집</h1>
      <p className="mb-6 text-sm text-gray-600">발행된 기사만 선택할 수 있습니다. 배치하지 않은 칸은 비워 두세요.</p>
      {!ready && !message && <p role="status">발행 기사를 불러오는 중입니다…</p>}
      <fieldset disabled={!ready || saving} className="min-w-0 space-y-8 disabled:opacity-60">
        {control('MAIN_HERO', '메인 톱기사')}
        <section aria-labelledby="initial-headlines">
          <h2 id="initial-headlines" className="mb-3 text-lg font-bold">홈에 바로 표시 · 서브 기사 1–6</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FIRST_HEADLINE_SLOTS.map((slot, index) => control(slot, `서브 기사 ${index + 1}`))}
          </div>
        </section>
        <section aria-labelledby="more-headlines">
          <h2 id="more-headlines" className="mb-2 text-lg font-bold">더보기 우선 배치 · 서브 기사 7–12</h2>
          <p className="mb-3 text-sm text-gray-600">선택한 기사부터 순서대로 표시하고, 남는 자리는 앞서 배치되지 않은 최신 기사로 채웁니다.</p>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {MORE_HEADLINE_SLOTS.map((slot, index) => control(slot, `서브 기사 ${index + 7}`))}
          </div>
        </section>
        <div className="flex justify-end border-t pt-6">
          <button type="button" onClick={saveHeadlines} disabled={!dirty} className="rounded bg-black px-6 py-3 font-bold text-white hover:bg-red-800 disabled:opacity-60">{saving ? '저장 중…' : '헤드라인 저장'}</button>
        </div>
      </fieldset>
      {message && <p role="status" className="mt-4 text-sm text-gray-700">{message}</p>}
    </div>
  );
}
