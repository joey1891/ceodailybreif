'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/utils/supabase';
import {
  describeNote, detectLanguage, docToSegments, numberNotes, segmentsToDoc, sourceHash, TRANSLATION_LANGUAGES,
  type ArticleDoc, type LangCode, type Segment, type SegmentNote, type TranslationMeta,
} from '@/lib/translation';

type Props = {
  currentLang: LangCode;
  getDoc: (lang: LangCode) => ArticleDoc;
  meta: Partial<Record<LangCode, TranslationMeta>>;
  isStale: (lang: LangCode) => boolean;
  onApply: (lang: LangCode, doc: ArticleDoc, meta?: TranslationMeta) => void;
  onSourceMoved: (lang: LangCode) => void;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  disabled: boolean;
};
type Progress = { state: 'wait' | 'translate' | 'review' | 'done' | 'error'; message?: string };

const CODES = Object.keys(TRANSLATION_LANGUAGES) as LangCode[];
const EMPTY: ArticleDoc = { title: '', content: '', hashtags: [], author_name: '', author_bio: '', seo_description: '', image_alt: '', image_caption: '' };
const hasText = (doc: ArticleDoc) => Boolean(doc.title.trim() || doc.content.replace(/<[^>]*>/g, '').trim());
const STATE_TEXT = { wait: '대기 중', translate: '번역 중…', review: '원문과 대조 중…', done: '완료, 검수 필요', error: '실패' };

async function request<T>(payload: object, signal: AbortSignal): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const response = await fetch('/api/admin/translate', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || '번역 시간이 초과되었거나 서버가 응답하지 않았습니다.');
  return result as T;
}

export default function TranslatePanel({ currentLang, getDoc, meta, isStale, onApply, onSourceMoved, busy, onBusyChange, disabled }: Props) {
  const [choices, setChoices] = useState<Partial<Record<LangCode, boolean>>>({});
  const [progress, setProgress] = useState<Partial<Record<LangCode, Progress>>>({});
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  // 번역된 탭에서 눌러도 번역문이 아니라 최초 원문에서 번역합니다.
  const origin = meta[currentLang]?.source_lang;
  const doc = getDoc(origin || currentLang);
  const ready = Boolean(doc.title.trim() && doc.content.replace(/<[^>]*>/g, '').trim());
  // 영어 탭에 한국어로 쓴 경우처럼 탭과 실제 언어가 다르면 원문을 맞는 탭으로 옮깁니다.
  const source = origin || detectLanguage(`${doc.title} ${doc.content}`) || currentLang;
  const moved = !origin && source !== currentLang;
  const targets = CODES.filter((lang) => lang !== source);
  const isChecked = (lang: LangCode) => (moved && lang === currentLang)
    || (choices[lang] ?? (!hasText(getDoc(lang)) || isStale(lang) || progress[lang]?.state === 'error'));
  const selected = targets.filter(isChecked);
  const label = (lang: LangCode) => TRANSLATION_LANGUAGES[lang].label;

  const start = async () => {
    const overwritten = selected.filter((lang) => lang !== currentLang && hasText(getDoc(lang)));
    if (moved && hasText(getDoc(source))) overwritten.unshift(source);
    if (overwritten.length && !window.confirm(`${overwritten.map(label).join(', ')} 탭의 기존 내용을 새 내용으로 바꿀까요?`)) return;

    const segments = docToSegments(doc);
    const source_hash = sourceHash(doc);
    const abort = new AbortController();
    controller.current = abort;
    onBusyChange(true); setChoices({});
    setProgress(Object.fromEntries(selected.map((lang) => [lang, { state: 'wait' }])));
    if (moved) { onApply(source, doc); onApply(currentLang, EMPTY); onSourceMoved(source); }

    const queue = [...selected];
    const mark = (lang: LangCode, value: Progress) => setProgress((previous) => ({ ...previous, [lang]: value }));
    const translate = async (lang: LangCode) => {
      try {
        mark(lang, { state: 'translate' });
        let result = await request<{ segments: Segment[]; notes?: SegmentNote[] }>({ step: 'translate', source, target: lang, segments }, abort.signal);
        mark(lang, { state: 'review' });
        const notes: string[] = [];
        try {
          result = await request({ step: 'review', source, target: lang, segments, translated: result.segments }, abort.signal);
        } catch (error) {
          if (abort.signal.aborted) throw error;
          notes.push('자동 대조 검토를 마치지 못했습니다. 원문과 더 꼼꼼히 비교해 주세요.');
        }
        notes.push(...[...(result.notes || []), ...numberNotes(segments, result.segments)].map((note) => describeNote(note, segments)));
        onApply(lang, segmentsToDoc(doc, result.segments), {
          review_status: 'machine', source_lang: source, source_hash, translated_at: new Date().toISOString(), notes,
        });
        mark(lang, { state: 'done' });
      } catch (error) {
        mark(lang, { state: 'error', message: abort.signal.aborted ? '중지했습니다.' : error instanceof Error ? error.message : '알 수 없는 오류' });
      }
    };
    await Promise.all([0, 1, 2].map(async () => { for (let lang = queue.shift(); lang; lang = queue.shift()) await translate(lang); }));
    controller.current = null; onBusyChange(false);
  };

  return (
    <section aria-label="기사 번역" className="mb-4 rounded border border-blue-200 bg-blue-50 p-4 text-sm text-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p><strong>기사 번역</strong> <span className="text-gray-600">원문: {label(source)}</span></p>
        {busy
          ? <button type="button" onClick={() => controller.current?.abort()} className="rounded border border-gray-400 bg-white px-4 py-2 font-bold">번역 중지</button>
          : <button type="button" onClick={start} disabled={disabled || !ready || !selected.length} className="rounded bg-blue-700 px-5 py-2 font-bold text-white hover:bg-blue-800 disabled:bg-gray-400">{selected.length}개 언어로 번역하기</button>}
      </div>
      {!ready && !busy && <p className="mt-2 text-gray-600">원문의 제목과 본문을 먼저 작성하세요.</p>}
      {ready && moved && !busy && <p className="mt-2 font-semibold text-amber-800">{label(currentLang)} 탭에 {label(source)}로 작성되어 있습니다. 번역하면 원문을 {label(source)} 탭으로 옮기고, {label(currentLang)} 탭은 번역문으로 채웁니다.</p>}
      <ul className="mt-3 flex flex-wrap gap-2">
        {targets.map((lang) => {
          const status = progress[lang];
          const note = status ? STATE_TEXT[status.state] : moved && lang === currentLang ? '필수'
            : isStale(lang) ? '원문이 바뀜' : meta[lang]?.review_status === 'machine' ? '검수 필요' : hasText(getDoc(lang)) ? '작성됨' : '';
          return (
            <li key={lang} className="rounded border border-gray-300 bg-white px-3 py-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={isChecked(lang)} disabled={busy || (moved && lang === currentLang)} onChange={(event) => setChoices((previous) => ({ ...previous, [lang]: event.target.checked }))} />
                <span className="font-semibold">{label(lang)}</span>
                {note && <span className={status?.state === 'error' ? 'text-red-700' : 'text-gray-600'}>{note}</span>}
              </label>
              {status?.message && <p className="mt-1 max-w-xs text-red-700">{status.message}</p>}
            </li>
          );
        })}
      </ul>
      <p role="status" className="mt-3 text-gray-600">{busy ? '언어마다 몇 분 걸릴 수 있습니다. 끝날 때까지 이 화면을 닫지 마세요.' : '번역문은 초안입니다. 언어별로 검수를 마쳐야 발행할 수 있습니다.'}</p>
    </section>
  );
}
