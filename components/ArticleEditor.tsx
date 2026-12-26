'use client';

import { useEffect, useRef, useState } from 'react';
import { normalizeArticleBody, videoEmbedUrl } from '@/lib/article-body';

type Props = {
  lang: string;
  value: string;
  onChange: (html: string) => void;
  uploadImage: (file: File) => Promise<string>;
  onUploadingChange: (uploading: boolean) => void;
};

const BLOCKS = [
  { value: 'p', label: '본문' },
  { value: 'h2', label: '소제목' },
  { value: 'h3', label: '작은 소제목' },
  { value: 'lead-text', label: '리드문' },
  { value: 'conclusion', label: '결론' },
  { value: 'blockquote', label: '인용문' },
];
const BLOCK_SELECTOR = 'p, h2, h3, h4, h5, h6, blockquote, pre, li, div, figure, table, ul, ol';
const STANDALONE = 'figure, table, ul, ol, .flow-box, .analysis-box, .table-responsive, .table-container, .article-image-wrapper';
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const elementAt = (node: Node | null) => (node instanceof Element ? node : node?.parentElement) || null;
const button = 'h-8 min-w-8 rounded px-2 text-sm font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-40';

function Tool({ label, title, action, disabled, className = '' }: { label: string; title: string; action: () => void; disabled: boolean; className?: string }) {
  return <button type="button" title={title} aria-label={title} disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={action} className={`${button} ${className}`}>{label}</button>;
}

/** 공개 기사와 같은 서식 위에서 바로 쓰는 본문 편집기. 강조 상자·표·사진 설명이 편집 중에도 유지됩니다. */
export default function ArticleEditor({ lang, value, onChange, uploadImage, onUploadingChange }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rangeRef = useRef<Range | null>(null);
  const initialValue = useRef(value);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (rootRef.current) rootRef.current.innerHTML = initialValue.current || '<p><br></p>';
    document.execCommand('defaultParagraphSeparator', false, 'p');
    const remember = () => {
      const selection = window.getSelection();
      if (selection?.rangeCount && rootRef.current?.contains(selection.anchorNode)) rangeRef.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, []);

  const emit = () => {
    const root = rootRef.current;
    if (!root) return;
    // 새로 넣은 사진은 설명을 대체 텍스트로도 사용합니다.
    root.querySelectorAll<HTMLImageElement>('figure img[data-new]').forEach((image) => { image.alt = image.closest('figure')?.querySelector('figcaption')?.textContent?.trim() || ''; });
    onChange(root.innerHTML);
  };

  const restore = () => {
    const root = rootRef.current;
    if (!root) return null;
    root.focus({ preventScroll: true });
    const selection = window.getSelection();
    let range = rangeRef.current;
    if (!range || !root.contains(range.startContainer)) {
      range = document.createRange(); range.selectNodeContents(root); range.collapse(false);
    }
    // 문단 전체를 선택하면 브라우저가 다음 문단 맨 앞까지 잡으므로 앞 문단 끝으로 되돌립니다.
    const start = elementAt(range.startContainer)?.closest(BLOCK_SELECTOR);
    const end = elementAt(range.endContainer)?.closest(BLOCK_SELECTOR);
    if (start && start !== end && !(end && start.contains(end))) {
      const inside = document.createRange();
      inside.setStart(range.startContainer, range.startOffset); inside.setEnd(start, start.childNodes.length);
      if (inside.toString().trim() === range.toString().trim()) range = inside;
    }
    selection?.removeAllRanges(); selection?.addRange(range);
    return range;
  };

  const placeCaret = (node: Node, atEnd = false) => {
    const range = document.createRange();
    range.selectNodeContents(node); range.collapse(!atEnd);
    const selection = window.getSelection();
    selection?.removeAllRanges(); selection?.addRange(range);
    rangeRef.current = range.cloneRange();
  };

  const run = (command: string, argument?: string) => {
    restore();
    document.execCommand('styleWithCSS', false, String(['foreColor', 'hiliteColor'].includes(command)));
    document.execCommand(command, false, argument);
    emit();
  };

  const currentBlock = () => {
    const root = rootRef.current;
    const block = elementAt(rangeRef.current?.startContainer || null)?.closest<HTMLElement>(BLOCK_SELECTOR);
    return root && block && block !== root && root.contains(block) && !block.matches('.article-container, .k-beauty-content') ? block : null;
  };

  const setBlock = (kind: string) => {
    const root = rootRef.current;
    const range = restore();
    if (!root || !range) return;
    const special = kind === 'lead-text' || kind === 'conclusion';
    document.execCommand('formatBlock', false, special ? 'p' : kind);
    const selected = window.getSelection()?.getRangeAt(0);
    root.querySelectorAll<HTMLElement>('p, h2, h3, blockquote, div.lead-text, div.conclusion').forEach((block) => {
      if (!selected?.intersectsNode(block)) return;
      block.classList.remove('lead-text', 'conclusion');
      if (special) block.classList.add(kind);
      if (!block.className) block.removeAttribute('class');
    });
    emit();
  };

  /** 사진·표·상자처럼 독립된 덩어리를 현재 문단 다음에 넣습니다. */
  const insertBlocks = (html: string, focusSelector?: string) => {
    const root = rootRef.current;
    if (!root) return;
    restore();
    const holder = document.createElement('template');
    holder.innerHTML = html;
    const nodes = [...holder.content.childNodes].filter((node) => node.nodeType === 1 || node.textContent?.trim());
    if (!nodes.length) return;
    let block = currentBlock();
    for (let outer = block?.parentElement?.closest<HTMLElement>(STANDALONE); outer && root.contains(outer); outer = outer.parentElement?.closest<HTMLElement>(STANDALONE)) block = outer;
    const empty = block && block.tagName === 'P' && !block.textContent?.trim() && !block.querySelector('img, iframe');
    if (block) block.after(...nodes);
    else (root.querySelector(':scope > .article-container:last-child') || root).append(...nodes);
    if (empty) block?.remove();
    const last = nodes[nodes.length - 1] as HTMLElement;
    if (last.nodeType !== 1 || last.matches(`${STANDALONE}, iframe, hr`)) {
      if (!last.nextSibling || !(last as Element).nextElementSibling) {
        const next = document.createElement('p'); next.innerHTML = '<br>'; last.after(next);
      }
    }
    const target = focusSelector && nodes.map((node) => (node as Element).querySelector?.(focusSelector)).find(Boolean);
    placeCaret(target || (last as Element).nextElementSibling || last, !target && !(last as Element).nextElementSibling);
    if (target) {
      const selection = window.getSelection();
      selection?.selectAllChildren(target);
    }
    emit();
  };

  const insertImages = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (!images.length) { alert('이미지 파일만 넣을 수 있습니다.'); return; }
    setUploading(true); onUploadingChange(true);
    try {
      for (const file of images) {
        const url = await uploadImage(file);
        insertBlocks(`<figure class="article-img"><img src="${escapeHtml(url)}" alt="" data-new><figcaption></figcaption></figure>`, 'figcaption');
      }
    } catch (error) {
      alert(`이미지 업로드 실패: ${error instanceof Error ? error.message : '다시 시도해 주세요.'}`);
    } finally { setUploading(false); onUploadingChange(false); }
  };

  const insertVideo = () => {
    const input = window.prompt('유튜브 또는 비메오 영상 주소를 입력하세요.');
    if (!input) return;
    const url = videoEmbedUrl(input);
    if (!url) { alert('유튜브 또는 비메오 영상 주소만 넣을 수 있습니다.'); return; }
    insertBlocks(`<iframe src="${escapeHtml(url)}" title="영상" allowfullscreen loading="lazy"></iframe>`);
  };

  const insertLink = () => {
    const url = window.prompt('연결할 주소를 입력하세요.', 'https://')?.trim();
    if (!url || url === 'https://') return;
    if (!/^(https?:\/\/|mailto:|tel:)/i.test(url)) { alert('https:// 로 시작하는 주소를 입력하세요.'); return; }
    const range = restore();
    if (range?.collapsed) run('insertHTML', `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`);
    else run('createLink', url);
  };

  const toggleHighlight = () => {
    const range = restore();
    if (!range) return;
    const existing = elementAt(range.commonAncestorContainer)?.closest('.highlight-red');
    if (existing && rootRef.current?.contains(existing)) { existing.replaceWith(...existing.childNodes); emit(); return; }
    if (!range.toString().trim()) { alert('강조할 글자를 먼저 선택하세요.'); return; }
    const start = elementAt(range.startContainer)?.closest(BLOCK_SELECTOR);
    if (start !== elementAt(range.endContainer)?.closest(BLOCK_SELECTOR)) { alert('한 문단 안에서 선택해 주세요.'); return; }
    const mark = document.createElement('span');
    mark.className = 'highlight-red';
    mark.append(range.extractContents()); range.insertNode(mark);
    placeCaret(mark, true); emit();
  };

  const removeBlock = () => {
    const root = rootRef.current;
    let block = currentBlock();
    if (!root || !block) return;
    for (let outer = block.parentElement?.closest<HTMLElement>(STANDALONE); outer && root.contains(outer); outer = outer.parentElement?.closest<HTMLElement>(STANDALONE)) block = outer;
    if (!window.confirm('커서가 있는 문단·사진·표·상자를 삭제할까요?')) return;
    const next = block.nextElementSibling || block.previousElementSibling;
    block.remove();
    if (!root.textContent?.trim() && !root.querySelector('img, iframe, table')) root.innerHTML = '<p><br></p>';
    placeCaret(next || root.firstElementChild || root); emit();
  };

  const handlePaste = (event: React.ClipboardEvent) => {
    event.preventDefault();
    const { clipboardData } = event;
    const html = clipboardData.getData('text/html');
    const text = clipboardData.getData('text/plain');
    const files = [...clipboardData.files].filter((file) => file.type.startsWith('image/'));
    if (files.length && !text.trim()) { insertImages(files); return; }
    const isSource = /<(?:!doctype|html|div|p|h[1-6]|figure|table|section|article)\b[^>]*>/i.test(text);
    if (!isSource && !html && !/\n/.test(text.trim())) { run('insertText', text); return; }
    const empty = !rootRef.current?.textContent?.trim() && !rootRef.current?.querySelector('img, iframe');
    let clean = isSource ? normalizeArticleBody(text) : html ? normalizeArticleBody(html, true) : '';
    if (!clean) clean = empty ? normalizeArticleBody(text) : text.split(/\n+/).filter((line) => line.trim()).map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    if (/<(?:p|div|h[1-6]|ul|ol|table|figure|blockquote|section|article|iframe|hr|img)\b/i.test(clean)) insertBlocks(clean);
    else run('insertHTML', clean);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    const block = currentBlock();
    // 사진 설명·상자 제목·표 안에서는 구조가 나뉘지 않게 줄만 바꾸거나 다음 문단으로 나갑니다.
    const inner = elementAt(rangeRef.current?.startContainer || null);
    const caption = inner?.closest('figcaption');
    if (caption) {
      event.preventDefault();
      const figure = caption.closest('figure')!;
      const next = document.createElement('p'); next.innerHTML = '<br>'; figure.after(next);
      placeCaret(next); emit();
    } else if (inner?.closest('.flow-box, .analysis-box, td, th') && !inner.closest('li')) {
      event.preventDefault(); run('insertLineBreak');
    } else if (block?.matches('.lead-text, .conclusion, h2, h3')) {
      event.preventDefault();
      const selection = window.getSelection();
      if (!selection?.rangeCount) return;
      const range = selection.getRangeAt(0);
      range.deleteContents(); range.setEndAfter(block.lastChild || block);
      const next = document.createElement('p');
      next.append(range.extractContents());
      if (!next.textContent) next.innerHTML = '<br>';
      block.after(next); placeCaret(next); emit();
    }
  };

  const divider = <span className="mx-1 h-5 w-px bg-gray-300" aria-hidden="true" />;

  return (
    <div>
      <div role="toolbar" aria-label="본문 편집 도구" className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-gray-300 bg-white p-2">
        <select aria-label="문단 형식" value="" disabled={uploading} onChange={(event) => setBlock(event.target.value)} className="h-8 rounded border border-gray-300 bg-white px-2 text-sm">
          <option value="" disabled>문단 형식</option>
          {BLOCKS.map((block) => <option key={block.value} value={block.value}>{block.label}</option>)}
        </select>
        {divider}
        <Tool label={'B'} title="굵게" disabled={uploading} action={() => run('bold')} className="font-black" />
        <Tool label={'I'} title="기울임" disabled={uploading} action={() => run('italic')} className="italic" />
        <Tool label={'U'} title="밑줄" disabled={uploading} action={() => run('underline')} className="underline" />
        <Tool label={'S'} title="취소선" disabled={uploading} action={() => run('strikeThrough')} className="line-through" />
        <Tool label={'형광펜'} title="선택한 글자 형광펜 강조" disabled={uploading} action={toggleHighlight} />
        <label className={`${button} flex cursor-pointer items-center gap-1`}>글자색
          <input type="color" defaultValue="#d32f2f" disabled={uploading} aria-label="글자색" onChange={(event) => run('foreColor', event.target.value)} className="h-5 w-5 cursor-pointer" />
        </label>
        <label className={`${button} flex cursor-pointer items-center gap-1`}>배경색
          <input type="color" defaultValue="#fff3bf" disabled={uploading} aria-label="배경색" onChange={(event) => run('hiliteColor', event.target.value)} className="h-5 w-5 cursor-pointer" />
        </label>
        {divider}
        <Tool label={'왼쪽'} title="왼쪽 정렬" disabled={uploading} action={() => run('justifyLeft')} />
        <Tool label={'가운데'} title="가운데 정렬" disabled={uploading} action={() => run('justifyCenter')} />
        <Tool label={'오른쪽'} title="오른쪽 정렬" disabled={uploading} action={() => run('justifyRight')} />
        {divider}
        <Tool label={'• 목록'} title="글머리 목록" disabled={uploading} action={() => run('insertUnorderedList')} />
        <Tool label={'1. 목록'} title="번호 목록" disabled={uploading} action={() => run('insertOrderedList')} />
        <Tool label={'링크'} title="링크 넣기" disabled={uploading} action={insertLink} />
        {divider}
        <Tool label={uploading ? '업로드 중…' : '이미지'} title="이미지 넣기" disabled={uploading} action={() => fileRef.current?.click()} className="bg-blue-50 text-blue-800" />
        <Tool label={'영상'} title="유튜브·비메오 영상 넣기" disabled={uploading} action={insertVideo} />
        <Tool label={'강조 상자'} title="강조 상자 넣기" disabled={uploading} action={() => insertBlocks('<div class="flow-box"><span class="box-title">상자 제목</span>내용을 입력하세요</div>', '.box-title')} />
        <Tool label="표" title="표 넣기" disabled={uploading} action={() => {
          const row = (tag: string) => `<tr>${`<${tag}><br></${tag}>`.repeat(3)}</tr>`;
          insertBlocks(`<div class="table-responsive"><table class="spec-table"><thead>${row('th')}</thead><tbody>${row('td').repeat(3)}</tbody></table></div>`, 'th');
        }} />
        <Tool label={'구분선'} title="구분선 넣기" disabled={uploading} action={() => insertBlocks('<hr>')} />
        {divider}
        <Tool label={'서식 지우기'} title="선택한 글자의 서식 지우기" disabled={uploading} action={() => run('removeFormat')} />
        <Tool label={'블록 삭제'} title="커서가 있는 문단·사진·표·상자 삭제" disabled={uploading} action={removeBlock} className="text-red-700" />
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden" aria-label="본문 이미지 파일"
          onChange={(event) => { const files = [...(event.target.files || [])]; event.target.value = ''; if (files.length) insertImages(files); }} />
      </div>
      <div className="h-[600px] overflow-y-auto bg-[#fcfcfc] px-4 py-6">
        <div ref={rootRef} lang={lang} role="textbox" aria-multiline="true" aria-label="기사 본문 편집" contentEditable suppressContentEditableWarning
          className="cdb-article-body min-h-[520px] focus:outline-none focus:ring-1 focus:ring-gray-400"
          onInput={emit} onPaste={handlePaste} onKeyDown={handleKeyDown}
          onClick={(event) => { const image = (event.target as Element).closest('img, iframe'); if (!image) return;
            const figure = image.closest('figure');
            if (figure && !figure.querySelector('figcaption')) figure.append(document.createElement('figcaption'));
            placeCaret(figure?.querySelector('figcaption') || image.parentElement!, true); }}
          onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
          onDrop={(event) => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
            if (range && rootRef.current?.contains(range.startContainer)) rangeRef.current = range;
            insertImages([...event.dataTransfer.files]);
          }} />
      </div>
    </div>
  );
}
