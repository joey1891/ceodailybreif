'use client';

import { useState, useMemo, useEffect, Suspense, useRef } from 'react';
import { supabase } from '@/utils/supabase';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Cropper from 'react-easy-crop';
import 'react-quill-new/dist/quill.snow.css';
import { normalizeArticleBody } from '@/lib/article-body';
import ArticleEditor from '@/components/ArticleEditor';
import TranslatePanel from '@/components/TranslatePanel';
import { detectLanguage, readTranslationMeta, sourceHash, TRANSLATION_LANGUAGES, type ArticleDoc, type LangCode, type TranslationMeta } from '@/lib/translation';
import { publicEmail, publicHttpsUrl, publicTelephone, slugify } from '@/lib/seo';

const SEO_FIELDS = ['seo_description', 'image_alt', 'image_caption'] as const;
type EditorialSeo = Partial<Record<(typeof SEO_FIELDS)[number], string>>;

const ReactQuill = dynamic(
  async () => {
    const { default: RQ } = await import('react-quill-new');
    // eslint-disable-next-line react/display-name
    return ({ forwardedRef, ...props }: any) => <RQ ref={forwardedRef} {...props} />;
  },
  { ssr: false, loading: () => <div className="h-96 flex items-center justify-center bg-gray-50 text-gray-500">에디터 로딩중...</div> }
);

const uploadImage = async (file: File, label = 'editorial-photo') => {
  const fileExt = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : '';
  const fileName = `${label}-${crypto.randomUUID()}${fileExt ? `.${fileExt}` : ''}`;
  const { error } = await supabase.storage.from('article_images').upload(fileName, file);
  if (error) throw error;
  return supabase.storage.from('article_images').getPublicUrl(fileName).data.publicUrl;
};

// 본문에 직접 들어 있는 사진(data:)은 저장소에 올리고 주소로 바꿉니다.
const storeInlineImages = async (html: string, uploaded: Map<string, string>) => {
  const sources = new Set([...html.matchAll(/<img\b[^>]*?\ssrc="(data:image\/[^"]+)"/gi)].map((match) => match[1]));
  for (const source of sources) {
    if (!uploaded.has(source)) {
      const blob = await (await fetch(source)).blob();
      uploaded.set(source, await uploadImage(new File([blob], `body.${blob.type.split('/')[1]}`, { type: blob.type }), 'article-body'));
    }
    html = html.replaceAll(source, uploaded.get(source)!);
  }
  return html;
};

const getCroppedImg = (imageSrc: string, pixelCrop: any, targetWidth: number, targetHeight: number): Promise<File> => {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.src = imageSrc;
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth; canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject('Canvas error');

      ctx.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height, 0, 0, targetWidth, targetHeight);
      canvas.toBlob((blob) => {
        if (blob) resolve(new File([blob], `cropped-${Date.now()}.jpg`, { type: 'image/jpeg' }));
        else reject('Blob conversion failed');
      }, 'image/jpeg', 0.95);
    };
    image.onerror = reject;
  });
};

// 💡 텍스트 박스의 드래그 이동과 크기 조절을 담당하는 컴포넌트
function DraggablePreview({ bgUrl, textHtml, aspect, x, y, w, h, onPosChange, onSizeChange }: any) {
  const containerRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleDragStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (boxRef.current && (e.target as HTMLElement).closest('.drag-handle')) {
      e.preventDefault();
      const rect = boxRef.current.getBoundingClientRect();
      setOffset({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      setIsDragging(true);
    }
  };

  const handleResizeStart = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault(); e.stopPropagation(); setIsResizing(true);
  };

  useEffect(() => {
    const handleMouseUp = () => { setIsDragging(false); setIsResizing(false); };
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current || !boxRef.current) return;
      const cRect = containerRef.current.getBoundingClientRect();

      if (isDragging) {
        let px = e.clientX - cRect.left - offset.x;
        let py = e.clientY - cRect.top - offset.y;
        let newX = (px / cRect.width) * 100;
        let newY = (py / cRect.height) * 100;
        onPosChange(Math.max(0, Math.min(100 - w, newX)), Math.max(0, Math.min(100 - h, newY)));
      } else if (isResizing) {
        const bRect = boxRef.current.getBoundingClientRect();
        let newWidthPx = e.clientX - bRect.left;
        let newHeightPx = e.clientY - bRect.top;
        let newW = (newWidthPx / cRect.width) * 100;
        let newH = (newHeightPx / cRect.height) * 100;
        onSizeChange(Math.max(10, Math.min(100 - x, newW)), Math.max(10, Math.min(100 - y, newH)));
      }
    };

    if (isDragging || isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => { window.removeEventListener('mousemove', handleMouseMove); window.removeEventListener('mouseup', handleMouseUp); };
  }, [isDragging, isResizing, offset, x, y, w, h, onPosChange, onSizeChange]);

  return (
    <div ref={containerRef} className="relative w-full border border-gray-300 rounded overflow-hidden shadow-sm bg-gray-100" style={{ aspectRatio: aspect }}>
      {bgUrl ? <img src={bgUrl} alt="Background" className="absolute inset-0 w-full h-full object-cover pointer-events-none" /> : <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-sm font-bold bg-white">배너 이미지가 없습니다</div>}
      {textHtml !== null && (
        <div ref={boxRef} className={`absolute flex flex-col shadow-lg border-2 ${isDragging || isResizing ? 'border-blue-500 bg-blue-50/40 ring-4 ring-blue-500/20' : 'border-dashed border-gray-400 hover:border-blue-500 hover:bg-blue-50/20'}`} style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}>
          <div className="w-full h-6 bg-gray-200/90 hover:bg-gray-300 cursor-move drag-handle flex items-center justify-center shrink-0 border-b border-gray-300 pointer-events-auto" onMouseDown={handleDragStart}>
            <div className="w-8 h-1.5 bg-gray-400 rounded-full pointer-events-none"></div>
          </div>
          <div className="flex-1 overflow-hidden pointer-events-none p-3 w-full h-full flex">
            <div dangerouslySetInnerHTML={{ __html: textHtml }} className="prose-p:m-0 w-full" />
          </div>
          <div className="absolute -right-2 -bottom-2 w-5 h-5 bg-blue-600 cursor-se-resize rounded-full shadow-md border-2 border-white" onMouseDown={handleResizeStart}></div>
        </div>
      )}
    </div>
  );
}

const LANGUAGES = [
  { code: 'en', label: '🇺🇸 English (Original)' },
  { code: 'ko', label: '🇰🇷 한국어' },
  { code: 'ja', label: '🇯🇵 日本語' },
  { code: 'zh-CN', label: '🇨🇳 中文' },
  { code: 'ru', label: '🇷🇺 Русский' },
  { code: 'mn', label: '🇲🇳 Монгол' },
  { code: 'vi', label: '🇻🇳 Tiếng Việt' }
] as const;

type MultiLangState = Record<string, string>;
type MultiLangTagsState = Record<string, string[]>;

const initialTextState: MultiLangState = LANGUAGES.reduce((acc, lang) => ({ ...acc, [lang.code]: '' }), {});
const initialTagsState: MultiLangTagsState = LANGUAGES.reduce((acc, lang) => ({ ...acc, [lang.code]: [] }), {});

function WriteArticleForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');

  const [currentLang, setCurrentLang] = useState<LangCode>('en');
  const [translationMeta, setTranslationMeta] = useState<Partial<Record<LangCode, TranslationMeta>>>({});
  const [isTranslating, setIsTranslating] = useState(false);
  const [showSource, setShowSource] = useState(true);
  const [editorVersion, setEditorVersion] = useState(0);
  const [editorMode, setEditorMode] = useState<'general' | 'html' | 'preview'>('general');

  const [title, setTitle] = useState<MultiLangState>(initialTextState);
  const [content, setContent] = useState<MultiLangState>(initialTextState);
  const [hashtags, setHashtags] = useState<MultiLangTagsState>(initialTagsState);
  const [hashtagInput, setHashtagInput] = useState('');
  
  const [category, setCategory] = useState('');
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [allowComments, setAllowComments] = useState(true);

  const [authorName, setAuthorName] = useState<MultiLangState>(initialTextState);
  const [authorUrl, setAuthorUrl] = useState('');
  const [authorDepartment, setAuthorDepartment] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [authorPhone, setAuthorPhone] = useState('');
  const [sourceUrls, setSourceUrls] = useState('');
  const [stableSlug, setStableSlug] = useState<string | null>(null);
  const [aiLanguages, setAiLanguages] = useState<LangCode[]>([]);
  const [legacyTranslations, setLegacyTranslations] = useState<LangCode[]>([]);
  const [editorialSeo, setEditorialSeo] = useState<Record<string, EditorialSeo>>({});
  const [authorBio, setAuthorBio] = useState<MultiLangState>(initialTextState);
  const [authorImageFile, setAuthorImageFile] = useState<File | null>(null);
  const [authorImagePreview, setAuthorImagePreview] = useState<string | null>(null);
  const [authorImageUrl, setAuthorImageUrl] = useState('');
  const authorFileInputRef = useRef<HTMLInputElement>(null);
  
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 프로필 배너 상태 (박스 제어 추가)
  const [profileBannerFile, setProfileBannerFile] = useState<File | null>(null);
  const [profileBannerPreview, setProfileBannerPreview] = useState<string | null>(null);
  const [profileBannerUrl, setProfileBannerUrl] = useState('');
  const [profileBannerLink, setProfileBannerLink] = useState('');
  const [profileBannerAlt, setProfileBannerAlt] = useState('');
  const [profileBannerVisible, setProfileBannerVisible] = useState(true);
  
  const [profileBannerHasText, setProfileBannerHasText] = useState(false);
  const [profileBannerText, setProfileBannerText] = useState('');
  const [profileBannerTextX, setProfileBannerTextX] = useState(10);
  const [profileBannerTextY, setProfileBannerTextY] = useState(10);
  const [profileBannerTextW, setProfileBannerTextW] = useState(50);
  const [profileBannerTextH, setProfileBannerTextH] = useState(50);
  const profileBannerFileInputRef = useRef<HTMLInputElement>(null);

  // 구독 배너 상태 (박스 제어 추가)
  const [subscribeBannerFile, setSubscribeBannerFile] = useState<File | null>(null);
  const [subscribeBannerPreview, setSubscribeBannerPreview] = useState<string | null>(null);
  const [subscribeBannerUrl, setSubscribeBannerUrl] = useState('');
  const [subscribeBannerLink, setSubscribeBannerLink] = useState('');
  const [subscribeBannerAlt, setSubscribeBannerAlt] = useState('');
  const [subscribeBannerVisible, setSubscribeBannerVisible] = useState(true);
  
  const [subscribeBannerHasText, setSubscribeBannerHasText] = useState(false);
  const [subscribeBannerText, setSubscribeBannerText] = useState('');
  const [subscribeBannerTextX, setSubscribeBannerTextX] = useState(10);
  const [subscribeBannerTextY, setSubscribeBannerTextY] = useState(10);
  const [subscribeBannerTextW, setSubscribeBannerTextW] = useState(50);
  const [subscribeBannerTextH, setSubscribeBannerTextH] = useState(50);
  const subscribeBannerFileInputRef = useRef<HTMLInputElement>(null);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBodyUploading, setIsBodyUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  type PasteTarget = 'thumbnail' | 'author' | 'profile_banner' | 'subscribe_banner';
  const [pasteTarget, setPasteTarget] = useState<PasteTarget>('thumbnail');
  const [cropModal, setCropModal] = useState<{ isOpen: boolean; imageSrc: string; target: PasteTarget | null }>({ isOpen: false, imageSrc: '', target: null });
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);

  const safeExtractString = (val: any) => {
    if (!val) return '';
    if (typeof val === 'string') {
      if (val.trim().startsWith('{')) {
        try { const parsed = JSON.parse(val); return parsed.en || parsed.ko || Object.values(parsed)[0] || ''; } catch { return val; }
      }
      return val;
    }
    if (typeof val === 'object') return val.en || val.ko || Object.values(val)[0] || '';
    return String(val);
  };

  useEffect(() => {
    const fetchCategories = async () => {
      const { data, error } = await supabase.from('categories').select('name').order('sort_order', { ascending: true });
      if (data && !error) {
        const uniqueCategories = data.map(item => item.name).filter(Boolean);
        if (uniqueCategories.length === 0) uniqueCategories.push('POLITICS', 'ECONOMY', 'INDUSTRY', 'K-TECH', 'K-CULTURE', 'K-BEAUTY', 'K-MEDICAL', 'K-PHARMA', 'K-ATTRACTIONS');
        setAvailableCategories(uniqueCategories as string[]);
        if (!editId && uniqueCategories.length > 0) setCategory(uniqueCategories[0]);
      }
    };

    const fetchArticle = async () => {
      if (!editId) return;
      const { data, error } = await supabase.from('articles').select('*').eq('id', editId).single();
      if (data) {
        const newTitle = { ...initialTextState }; const newContent = { ...initialTextState }; const newHashtags = { ...initialTagsState };
        const newAuthorName = { ...initialTextState }; const newAuthorBio = { ...initialTextState };

        newTitle['en'] = safeExtractString(data.title); 
        newContent['en'] = normalizeArticleBody(safeExtractString(data.content));
        newAuthorName['en'] = safeExtractString(data.author_name) || 'Editor-in-Chief';
        newAuthorBio['en'] = safeExtractString(data.author_bio);

        try {
          const parsedTags = data.hashtags ? JSON.parse(data.hashtags) : [];
          if (Array.isArray(parsedTags)) newHashtags['en'] = parsedTags;
          else if (typeof parsedTags === 'object') { const tags = parsedTags.en || parsedTags.ko || Object.values(parsedTags)[0]; newHashtags['en'] = Array.isArray(tags) ? tags : []; }
          else newHashtags['en'] = [];
        } catch(e) { newHashtags['en'] = typeof data.hashtags === 'string' ? [data.hashtags] : []; }

        if (data.translations) {
          Object.keys(data.translations).forEach(lang => {
            if (lang !== 'en' && LANGUAGES.some(l => l.code === lang)) {
              newTitle[lang] = data.translations[lang].title || ''; 
              newContent[lang] = normalizeArticleBody(data.translations[lang].content);
              newHashtags[lang] = data.translations[lang].hashtags || [];
              newAuthorName[lang] = data.translations[lang].author_name || ''; 
              newAuthorBio[lang] = data.translations[lang].author_bio || '';
            }
          });
        }
        setTranslationMeta(Object.fromEntries(LANGUAGES.flatMap(({ code }) => {
          const info = readTranslationMeta(data.translations?.[code]);
          return info ? [[code, info]] : [];
        })));
        setTitle(newTitle); setContent(newContent); setHashtags(newHashtags); 
        setAuthorName(newAuthorName); setAuthorBio(newAuthorBio);
        setCategory(data.category || 'POLITICS'); 
        setImageUrl(data.image_url || '');
        setAuthorUrl(data.author_url || '');
        setAuthorDepartment(data.author_department || '');
        setAuthorEmail(data.author_email || '');
        setAuthorPhone(data.author_phone || '');
        setSourceUrls(Array.isArray(data.source_urls) ? data.source_urls.join('\n') : '');
        setStableSlug(data.url_slug ?? (data.published_at || data.is_published ? slugify(data.title) : null));
        setAiLanguages(Array.isArray(data.ai_translated_languages) ? data.ai_translated_languages : []);
        setLegacyTranslations(LANGUAGES.filter(({ code }) => code !== 'en' && data.translations?.[code]?.title && data.translations?.[code]?.content).map(({ code }) => code));
        setEditorialSeo(Object.fromEntries(LANGUAGES.map(({ code }) => [code,
          Object.fromEntries(SEO_FIELDS.map((field) => {
            const value = code === 'en' ? data[field] : data.translations?.[code]?.[field];
            return [field, typeof value === 'string' ? value : ''];
          })),
        ])));
        setAuthorImageUrl(data.author_image_url || '');
        if (data.allow_comments !== undefined) setAllowComments(data.allow_comments);

        // 배너 데이터 및 좌표/크기/상태 로드
        setProfileBannerUrl(data.profile_banner_url || '');
        setProfileBannerLink(data.profile_banner_link || '');
        setProfileBannerAlt(data.profile_banner_alt || ''); 
        if (data.profile_banner_visible !== undefined) setProfileBannerVisible(data.profile_banner_visible);
        
        setProfileBannerHasText(data.profile_banner_has_text ?? false);
        setProfileBannerText(data.profile_banner_text || '');
        setProfileBannerTextX(data.profile_banner_text_x ?? 10);
        setProfileBannerTextY(data.profile_banner_text_y ?? 10);
        setProfileBannerTextW(data.profile_banner_text_w ?? 50);
        setProfileBannerTextH(data.profile_banner_text_h ?? 50);

        setSubscribeBannerUrl(data.subscribe_banner_url || '');
        setSubscribeBannerLink(data.subscribe_banner_link || '');
        setSubscribeBannerAlt(data.subscribe_banner_alt || ''); 
        if (data.subscribe_banner_visible !== undefined) setSubscribeBannerVisible(data.subscribe_banner_visible);
        
        setSubscribeBannerHasText(data.subscribe_banner_has_text ?? false);
        setSubscribeBannerText(data.subscribe_banner_text || '');
        setSubscribeBannerTextX(data.subscribe_banner_text_x ?? 10);
        setSubscribeBannerTextY(data.subscribe_banner_text_y ?? 10);
        setSubscribeBannerTextW(data.subscribe_banner_text_w ?? 50);
        setSubscribeBannerTextH(data.subscribe_banner_text_h ?? 50);
      }
    };

    Promise.all([fetchCategories(), fetchArticle()]).finally(() => setIsLoading(false));
  }, [editId]);

  useEffect(() => { if (thumbnailFile) { const u = URL.createObjectURL(thumbnailFile); setThumbnailPreview(u); return () => URL.revokeObjectURL(u); } else setThumbnailPreview(null); }, [thumbnailFile]);
  useEffect(() => { if (authorImageFile) { const u = URL.createObjectURL(authorImageFile); setAuthorImagePreview(u); return () => URL.revokeObjectURL(u); } else setAuthorImagePreview(null); }, [authorImageFile]);
  useEffect(() => { if (profileBannerFile) { const u = URL.createObjectURL(profileBannerFile); setProfileBannerPreview(u); return () => URL.revokeObjectURL(u); } else setProfileBannerPreview(null); }, [profileBannerFile]);
  useEffect(() => { if (subscribeBannerFile) { const u = URL.createObjectURL(subscribeBannerFile); setSubscribeBannerPreview(u); return () => URL.revokeObjectURL(u); } else setSubscribeBannerPreview(null); }, [subscribeBannerFile]);

  const handleFileSelect = (file: File, target: PasteTarget) => {
    if (!file.type.startsWith('image/')) { alert('이미지 파일만 업로드 가능합니다.'); return; }
    if (target === 'thumbnail') { setThumbnailFile(file); } else {
      const reader = new FileReader();
      reader.onload = (e) => { setCropModal({ isOpen: true, imageSrc: e.target?.result as string, target }); setCrop({ x: 0, y: 0 }); setZoom(1); };
      reader.readAsDataURL(file);
    }
  };

  // 선택한 사진 칸에 Ctrl+V로 이미지 넣기. 입력창과 본문 편집기의 붙여넣기는 건드리지 않습니다.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')) return;
      const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'));
      if (!file) return;
      event.preventDefault(); handleFileSelect(file, pasteTarget);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pasteTarget]);

  const handleCropSave = async () => {
    if (!croppedAreaPixels || !cropModal.target) return;
    try {
      if (cropModal.target === 'author') { const f = await getCroppedImg(cropModal.imageSrc, croppedAreaPixels, 300, 400); setAuthorImageFile(f); } 
      else if (cropModal.target === 'profile_banner') { const f = await getCroppedImg(cropModal.imageSrc, croppedAreaPixels, 800, 200); setProfileBannerFile(f); } 
      else if (cropModal.target === 'subscribe_banner') { const f = await getCroppedImg(cropModal.imageSrc, croppedAreaPixels, 800, 800); setSubscribeBannerFile(f); }
      setCropModal({ isOpen: false, imageSrc: '', target: null });
    } catch (e) { alert('이미지 편집 중 오류가 발생했습니다.'); }
  };

  const miniModules = useMemo(() => ({
    toolbar: [ [{ 'size': ['small', false, 'large', 'huge'] }], ['bold', 'italic', 'underline', 'strike'], [{ 'color': [] }, { 'background': [] }], [{ 'align': [] }], ['clean'] ],
  }), []);

  const handleHashtagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault(); const val = hashtagInput.trim();
      if (val) {
        const newTags = val.split('#').map(tag => tag.trim()).filter(tag => tag.length > 0);
        setHashtags(prev => { const currentTags = prev[currentLang] || []; const tagsToAdd = newTags.filter(tag => !currentTags.includes(tag)); if (tagsToAdd.length > 0) return { ...prev, [currentLang]: [...currentTags, ...tagsToAdd] }; return prev; });
      }
      setHashtagInput('');
    }
  };

  const removeHashtag = (tagToRemove: string) => { setHashtags(prev => ({ ...prev, [currentLang]: (prev[currentLang] || []).filter(tag => tag !== tagToRemove) })); };
  const handleClearThumbnail = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setThumbnailFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; };
  const handleClearAuthorImage = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setAuthorImageFile(null); setAuthorImageUrl(''); if (authorFileInputRef.current) authorFileInputRef.current.value = ''; };
  const handleClearProfileBanner = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setProfileBannerFile(null); setProfileBannerUrl(''); if (profileBannerFileInputRef.current) profileBannerFileInputRef.current.value = ''; };
  const handleClearSubscribeBanner = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setSubscribeBannerFile(null); setSubscribeBannerUrl(''); if (subscribeBannerFileInputRef.current) subscribeBannerFileInputRef.current.value = ''; };

  const getDoc = (lang: LangCode): ArticleDoc => ({
    title: title[lang] || '', content: content[lang] || '', hashtags: hashtags[lang] || [],
    author_name: authorName[lang] || '', author_bio: authorBio[lang] || '',
    seo_description: editorialSeo[lang]?.seo_description || '', image_alt: editorialSeo[lang]?.image_alt || '', image_caption: editorialSeo[lang]?.image_caption || '',
  });
  const applyDoc = (lang: LangCode, doc: ArticleDoc, meta?: TranslationMeta) => {
    setTitle((prev) => ({ ...prev, [lang]: doc.title })); setContent((prev) => ({ ...prev, [lang]: doc.content }));
    setHashtags((prev) => ({ ...prev, [lang]: doc.hashtags }));
    setAuthorName((prev) => ({ ...prev, [lang]: doc.author_name })); setAuthorBio((prev) => ({ ...prev, [lang]: doc.author_bio }));
    setEditorialSeo((prev) => ({ ...prev, [lang]: { seo_description: doc.seo_description, image_alt: doc.image_alt, image_caption: doc.image_caption } }));
    setTranslationMeta((prev) => ({ ...prev, [lang]: meta }));
    setEditorVersion((version) => version + 1);
  };
  const sourceHashes: Partial<Record<LangCode, string>> = {};
  const isStale = (lang: LangCode) => {
    const info = translationMeta[lang];
    if (!info) return false;
    sourceHashes[info.source_lang] ??= sourceHash(getDoc(info.source_lang));
    return sourceHashes[info.source_lang] !== info.source_hash;
  };
  const currentMeta = translationMeta[currentLang];
  const comparing = Boolean(currentMeta && showSource);
  const langNames = (langs: LangCode[]) => langs.map((lang) => TRANSLATION_LANGUAGES[lang].label).join(', ');

  const handleSubmit = async (e: React.FormEvent, isPublished: boolean) => {
    e.preventDefault();
    const profileUrl = publicHttpsUrl(authorUrl);
    if (authorUrl.trim() && !profileUrl) { alert('작성자 프로필은 공개 HTTPS 주소를 입력하세요.'); return; }
    const email = publicEmail(authorEmail);
    const phone = publicTelephone(authorPhone);
    const sources = [...new Set(sourceUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean))];
    if (authorEmail.trim() && !email) { alert('공개 업무 이메일 주소를 확인하세요.'); return; }
    if (authorPhone.trim() && !phone) { alert('공개 업무 전화번호를 확인하세요.'); return; }
    if (sources.length > 12 || sources.some((url) => !publicHttpsUrl(url))) { alert('기사 출처는 공개 HTTPS 주소로 한 줄에 하나씩, 최대 12개를 입력하세요.'); return; }
    const markedAi = LANGUAGES.filter(({ code }) => code !== 'en' && (aiLanguages.includes(code) || Boolean(translationMeta[code]))).map(({ code }) => code);
    if (Object.values(content).some((html) => />상자 제목<|내용을 입력하세요/.test(html))) { alert('강조 상자에 안내 문구가 남아 있습니다. 내용을 입력하거나 상자를 삭제하세요.'); return; }
    if (isPublished) {
      if (!title.en?.trim() || !normalizeArticleBody(content.en)) { alert('기준 원문인 영어 제목과 본문을 작성한 뒤 발행하세요.'); return; }
      const detected = detectLanguage(`${title.en} ${content.en}`);
      if (detected && detected !== 'en') { alert('영어 원문 탭의 제목과 본문을 확인하세요.'); return; }
      const newUnmarked = LANGUAGES.find(({ code }) => code !== 'en' && title[code]?.trim() && normalizeArticleBody(content[code]) && !legacyTranslations.includes(code) && !markedAi.includes(code));
      if (newUnmarked) { setCurrentLang(newUnmarked.code); alert('새 번역본은 영어 원문으로 AI 번역을 실행하거나, 외부 AI 번역본인 경우 해당 언어의 확인란을 선택하세요.'); return; }
      const translated = Object.keys(translationMeta) as LangCode[];
      const unreviewed = translated.filter((lang) => translationMeta[lang]?.review_status === 'machine');
      if (unreviewed.length) { setCurrentLang(unreviewed[0]); alert(`검수하지 않은 번역이 있습니다: ${langNames(unreviewed)}\n각 언어 탭에서 확인하고 '검수 완료'를 누른 뒤 발행하세요.`); return; }
      const stale = translated.filter(isStale);
      if (stale.length) { setCurrentLang(stale[0]); alert(`영어 원문 변경 후 번역을 다시 검수하세요: ${langNames(stale)}`); return; }
    }
    setIsSubmitting(true);
    let finalImageUrl = imageUrl; let finalAuthorImageUrl = authorImageUrl; let finalProfileBannerUrl = profileBannerUrl; let finalSubscribeBannerUrl = subscribeBannerUrl;

    const finalContent: MultiLangState = {};
    try {
      if (thumbnailFile) finalImageUrl = await uploadImage(thumbnailFile, slugify(title.en, 55) || 'article-cover');
      if (authorImageFile) finalAuthorImageUrl = await uploadImage(authorImageFile);
      if (profileBannerFile) finalProfileBannerUrl = await uploadImage(profileBannerFile);
      if (subscribeBannerFile) finalSubscribeBannerUrl = await uploadImage(subscribeBannerFile);
      const uploadedInline = new Map<string, string>();
      for (const { code } of LANGUAGES) finalContent[code] = await storeInlineImages(normalizeArticleBody(content[code]), uploadedInline);
    } catch (err: any) { alert(`업로드 실패: ${err.message}`); setIsSubmitting(false); return; }

    const translationsData: any = {};
    LANGUAGES.forEach((lang) => {
      if (lang.code !== 'en') {
        const tTitle = title[lang.code]; const tContent = finalContent[lang.code]; const tHashtags = hashtags[lang.code] || [];
        const tAuthorName = authorName[lang.code]; const tAuthorBio = authorBio[lang.code];
        if (tTitle || tContent || tHashtags.length > 0 || tAuthorName || tAuthorBio) {
          translationsData[lang.code] = { title: tTitle, content: tContent, hashtags: tHashtags, author_name: tAuthorName, author_bio: tAuthorBio,
            ...Object.fromEntries(SEO_FIELDS.flatMap((field) => editorialSeo[lang.code]?.[field]?.trim() ? [[field, editorialSeo[lang.code]?.[field]?.trim()]] : [])),
          };
        }
      }
      // 검수 상태. 영어 본문은 articles 열에 저장되므로 translations.en 에는 이 정보만 들어갑니다.
      const info = translationMeta[lang.code];
      if (info && (lang.code === 'en' || translationsData[lang.code])) {
        translationsData[lang.code] = { ...translationsData[lang.code], ...info, notes: info.review_status === 'machine' ? info.notes : undefined };
      }
    });

    const articleData = {
      title: title['en'], content: finalContent.en, hashtags: JSON.stringify(hashtags['en'] || []), category,
      image_url: finalImageUrl, 
      image_alt: editorialSeo.en?.image_alt?.trim() || null,
      image_caption: editorialSeo.en?.image_caption?.trim() || null,
      seo_description: editorialSeo.en?.seo_description?.trim() || null,
      author_url: profileUrl || null,
      author_department: authorDepartment.trim() || null,
      author_email: email || null,
      author_phone: phone || null,
      source_urls: sources,
      source_language: 'en',
      url_slug: stableSlug ?? (isPublished ? slugify(title.en) : null),
      ai_translated_languages: markedAi.filter((lang) => Boolean(translationsData[lang]?.title && translationsData[lang]?.content)),
      author_name: authorName['en'] || 'Editor-in-Chief', author_bio: authorBio['en'], author_image_url: finalAuthorImageUrl, 
      allow_comments: allowComments,
      
      profile_banner_url: finalProfileBannerUrl, 
      profile_banner_link: profileBannerLink, 
      profile_banner_alt: profileBannerAlt,
      profile_banner_visible: profileBannerVisible,
      profile_banner_has_text: profileBannerHasText,
      profile_banner_text: profileBannerHasText ? profileBannerText : '',
      profile_banner_text_x: profileBannerTextX, 
      profile_banner_text_y: profileBannerTextY,
      profile_banner_text_w: profileBannerTextW,
      profile_banner_text_h: profileBannerTextH,
      
      subscribe_banner_url: finalSubscribeBannerUrl, 
      subscribe_banner_link: subscribeBannerLink, 
      subscribe_banner_alt: subscribeBannerAlt,
      subscribe_banner_visible: subscribeBannerVisible,
      subscribe_banner_has_text: subscribeBannerHasText,
      subscribe_banner_text: subscribeBannerHasText ? subscribeBannerText : '',
      subscribe_banner_text_x: subscribeBannerTextX, 
      subscribe_banner_text_y: subscribeBannerTextY,
      subscribe_banner_text_w: subscribeBannerTextW,
      subscribe_banner_text_h: subscribeBannerTextH,
      
      is_published: isPublished, translations: translationsData, updated_at: new Date().toISOString()
    };

    let error;
    if (editId) { const { error: updateError } = await supabase.from('articles').update(articleData).eq('id', editId); error = updateError; } 
    else { const { error: insertError } = await supabase.from('articles').insert([articleData]); error = insertError; }

    setIsSubmitting(false);
    if (error) alert('저장 중 오류가 발생했습니다: ' + error.message); 
    else { alert(editId ? '수정되었습니다.' : (isPublished ? '기사가 발행되었습니다.' : '임시저장 되었습니다.')); router.push('/admin/articles'); }
  };

  if (isLoading) return <div className="text-center py-20 font-bold text-black">데이터 로딩중...</div>;

  return (
    <div className={`${comparing ? 'max-w-[1500px]' : 'max-w-5xl'} mx-auto bg-gray-50 p-8 min-h-screen relative`}>
      <div className="bg-white p-8 rounded-lg shadow-sm border border-gray-200">
        <div className="flex justify-between items-center mb-6 pb-4 border-b border-gray-300">
          <h1 className="text-2xl font-bold text-black">새 기사 작성</h1>
          <Link href="/admin/articles" className="text-sm text-gray-500 hover:text-black">목록으로 돌아가기</Link>
        </div>
        
        <form className="space-y-6 text-black">
          {/* 카테고리 & 댓글 설정 영역 */}
          <div className="flex flex-col md:flex-row gap-6">
            <div className="flex-1">
              <label className="block text-sm font-bold text-gray-700 mb-2">카테고리</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full border border-gray-300 rounded p-2 focus:outline-none focus:border-black">
                {availableCategories.map((cat, idx) => <option key={idx} value={cat}>{cat}</option>)}
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-sm font-bold text-gray-700 mb-2">기사 하단 댓글 활성화</label>
              <label className="flex items-center gap-2 cursor-pointer bg-gray-100 border border-gray-300 px-4 py-2 rounded shadow-sm w-max">
                <span className={`text-sm font-bold ${allowComments ? 'text-green-600' : 'text-gray-400'}`}>{allowComments ? '댓글 허용됨 (ON)' : '댓글 차단됨 (OFF)'}</span>
                <input type="checkbox" checked={allowComments} onChange={(e) => setAllowComments(e.target.checked)} className="w-4 h-4"/>
              </label>
            </div>
          </div>

          {/* 작성자 이미지 영역 */}
          <div className="bg-gray-50 p-6 rounded border border-gray-200">
            <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
              <svg className="w-5 h-5 text-gray-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd"></path></svg>
              작성자 프로필 사진 (공통)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-3 flex flex-col items-center">
                <div onMouseDownCapture={() => setPasteTarget('author')} onDragOver={(e) => { e.preventDefault(); setPasteTarget('author'); }} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0], 'author'); }} onClick={() => { authorFileInputRef.current?.click(); setPasteTarget('author'); }} className={`w-32 h-40 rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer relative overflow-hidden group transition-colors ${pasteTarget === 'author' ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-white hover:bg-gray-50'}`}>
                  <input type="file" accept="image/*" ref={authorFileInputRef} onChange={(e) => { if(e.target.files?.[0]) handleFileSelect(e.target.files[0], 'author'); }} className="hidden" />
                  {authorImagePreview || authorImageUrl ? (
                    <><img src={authorImagePreview || authorImageUrl} alt="Author" className="w-full h-full object-cover" /><div className="absolute inset-0 bg-black/50 hidden group-hover:flex items-center justify-center text-white text-xs font-bold">변경</div></>
                  ) : <span className="text-xs text-gray-400 text-center px-2 leading-relaxed">클릭 또는 <span className="text-blue-600 font-bold">Ctrl+V</span></span>}
                </div>
                {(authorImagePreview || authorImageUrl) && <button type="button" onClick={handleClearAuthorImage} className="mt-2 text-xs text-red-500 font-bold hover:underline">사진 삭제</button>}
              </div>
              <div className="md:col-span-9 flex flex-col justify-center">
                <p className="text-sm text-gray-600 bg-white p-4 border border-gray-200 rounded-md shadow-sm">💡 <strong>작성자의 이름과 이력/소개(Bio)는 하단의 <span className="text-blue-600">[언어 선택 탭]</span>에서 언어별로 각각 입력할 수 있습니다.</strong></p>
              </div>
            </div>
          </div>

          {/* 에디터 탭 및 언어 설정 */}
          <div className="mt-8 pt-4 border-t border-gray-200">
            <TranslatePanel getDoc={getDoc} meta={translationMeta} isStale={isStale} onApply={applyDoc} busy={isTranslating} onBusyChange={setIsTranslating} disabled={isSubmitting || isBodyUploading} />
            <label className="block text-sm font-bold text-blue-600 mb-2">입력 언어 선택 (Author, Title, Tags, Content)</label>
            <nav className="flex space-x-2 overflow-x-auto" aria-label="Tabs">
              {LANGUAGES.map((lang) => (<button key={lang.code} type="button" disabled={isBodyUploading || isTranslating} onClick={() => setCurrentLang(lang.code)} className={`py-2 px-4 border rounded-t-md font-medium text-sm transition-colors whitespace-nowrap ${currentLang === lang.code ? 'border-gray-300 border-b-transparent bg-white text-black font-bold -mb-px z-10' : 'border-transparent bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>{lang.label}{translationMeta[lang.code] && <span className={translationMeta[lang.code]?.review_status === 'machine' ? 'ml-1 text-amber-700' : 'ml-1 text-green-700'}>{translationMeta[lang.code]?.review_status === 'machine' ? '검수 필요' : '검수 완료'}</span>}</button>))}
            </nav>
          </div>

          <div className="border border-gray-300 rounded-b-md rounded-tr-md bg-white">
          {currentMeta && !isTranslating && (
            <div className={`border-b p-4 text-sm ${currentMeta.review_status === 'machine' ? 'border-amber-200 bg-amber-50' : 'border-green-200 bg-green-50'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-bold">{currentMeta.review_status === 'machine' ? `${langNames([currentLang])} 번역 초안입니다. 원문과 비교해 고친 뒤 검수 완료를 누르세요.` : `${langNames([currentLang])} 번역 검수를 마쳤습니다.`}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowSource((shown) => !shown)} className="rounded border border-gray-400 bg-white px-3 py-1.5 font-semibold">{showSource ? '원문 숨기기' : '원문과 나란히 보기'}</button>
                  <button type="button" onClick={() => {
                    if (currentMeta.review_status === 'reviewed' && isStale(currentLang) && !window.confirm('변경된 원문과 번역문을 다시 대조했고 필요한 수정까지 반영했나요?')) return;
                    const reviewed = currentMeta.review_status === 'machine' || isStale(currentLang);
                    setTranslationMeta((prev) => ({ ...prev, [currentLang]: { ...currentMeta, review_status: reviewed ? 'reviewed' : 'machine', source_hash: reviewed ? sourceHash(getDoc(currentMeta.source_lang)) : currentMeta.source_hash } }));
                  }} className={`rounded px-3 py-1.5 font-bold ${currentMeta.review_status === 'machine' || isStale(currentLang) ? 'bg-green-700 text-white hover:bg-green-800' : 'border border-gray-400 bg-white'}`}>{isStale(currentLang) ? '재검수 완료' : currentMeta.review_status === 'machine' ? '검수 완료' : '검수 취소'}</button>
                </div>
              </div>
              {isStale(currentLang) && <p className="mt-2 font-semibold text-red-700">번역한 뒤 원문이 바뀌었습니다. 바뀐 내용을 반영하거나 다시 번역하세요.</p>}
              {currentMeta.review_status === 'machine' && Boolean(currentMeta.notes?.length) && <div className="mt-3"><p className="font-semibold">꼭 확인할 부분</p><ul className="mt-1 list-disc space-y-1 pl-5">{currentMeta.notes?.map((note, index) => <li key={index}>{note}</li>)}</ul></div>}
            </div>
          )}
          <div className={comparing ? 'grid xl:grid-cols-2' : ''}>
          {comparing && currentMeta && (
            <aside aria-label="번역 원문" className="border-b border-gray-200 bg-gray-50 p-6 xl:border-b-0 xl:border-r">
              <div className="space-y-3 xl:sticky xl:top-4 xl:max-h-[95vh] xl:overflow-y-auto">
                <p className="text-sm font-bold text-gray-600">원문 ({langNames([currentMeta.source_lang])})</p>
                <p className="text-lg font-bold">{title[currentMeta.source_lang]}</p>
                {([['작성자', authorName[currentMeta.source_lang]], ['작성자 소개', authorBio[currentMeta.source_lang]], ['해시태그', (hashtags[currentMeta.source_lang] || []).join(', ')], ['기사 요약', editorialSeo[currentMeta.source_lang]?.seo_description], ['사진 대체 텍스트', editorialSeo[currentMeta.source_lang]?.image_alt], ['사진 캡션', editorialSeo[currentMeta.source_lang]?.image_caption]]).filter(([, text]) => text).map(([name, text]) => <p key={name} className="text-sm"><strong>{name}:</strong> {text}</p>)}
                <div lang={currentMeta.source_lang} className="cdb-article-body" dangerouslySetInnerHTML={{ __html: normalizeArticleBody(content[currentMeta.source_lang]) }} />
              </div>
            </aside>
          )}
          <div inert={isTranslating} className={`min-w-0 space-y-6 p-6 ${isTranslating ? 'opacity-50' : ''}`}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-6 border-b border-gray-100">
              <div><label className="block text-sm font-bold text-gray-700 mb-2">작성자 이름 <span className="text-blue-500 font-normal">[{currentLang.toUpperCase()}]</span></label><input type="text" value={authorName[currentLang] || ''} onChange={(e) => setAuthorName(prev => ({ ...prev, [currentLang]: e.target.value }))} className="w-full border border-gray-300 rounded p-2 focus:outline-none focus:border-black" /></div>
              <div><label className="block text-sm font-bold text-gray-700 mb-2">작성자 소개 (Bio) <span className="text-blue-500 font-normal">[{currentLang.toUpperCase()}]</span></label><textarea value={authorBio[currentLang] || ''} onChange={(e) => setAuthorBio(prev => ({ ...prev, [currentLang]: e.target.value }))} rows={2} className="w-full border border-gray-300 rounded p-2 focus:outline-none focus:border-black resize-none" /></div>
            </div>
            <fieldset className="grid grid-cols-1 gap-3 rounded border p-4 sm:grid-cols-3">
              <legend className="px-2 font-bold">작성자 공개 정보 · 모든 언어 공통</legend>
              <p className="text-sm text-gray-600 sm:col-span-3">발행하면 독자와 검색엔진에 공개됩니다. 공개에 동의한 업무용 이메일과 연락처만 입력하세요.</p>
              <label className="text-sm font-semibold">부서 / 담당 분야<input value={authorDepartment} maxLength={100} onChange={(e) => setAuthorDepartment(e.target.value)} className="mt-1 block w-full rounded border p-2 font-normal" /></label>
              <label className="text-sm font-semibold">공개 업무 이메일<input type="email" value={authorEmail} maxLength={254} onChange={(e) => setAuthorEmail(e.target.value)} className="mt-1 block w-full rounded border p-2 font-normal" /></label>
              <label className="text-sm font-semibold">공개 업무 전화<input type="tel" value={authorPhone} maxLength={30} onChange={(e) => setAuthorPhone(e.target.value)} className="mt-1 block w-full rounded border p-2 font-normal" /></label>
            </fieldset>
            {currentLang !== 'en' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(translationMeta[currentLang]) || aiLanguages.includes(currentLang)} disabled={Boolean(translationMeta[currentLang])} onChange={(e) => setAiLanguages((previous) => e.target.checked ? [...new Set([...previous, currentLang])] : previous.filter((lang) => lang !== currentLang))} /> {translationMeta[currentLang] ? 'AI 번역 기록 있음' : '이 본문은 영어 원문을 AI로 번역했으며, 원문과 대조했습니다.'}</label>}
            <label className="block text-sm font-semibold">기사 출처 · 공개 HTTPS 주소, 한 줄에 하나
              <textarea value={sourceUrls} onChange={(e) => setSourceUrls(e.target.value)} rows={3} className="mt-1 block w-full rounded border p-2 font-normal" />
            </label>
            <div><label className="block text-sm font-bold text-gray-700 mb-2">기사 제목 <span className="text-blue-500 font-normal">[{currentLang.toUpperCase()}]</span></label><input type="text" value={title[currentLang] || ''} onChange={(e) => setTitle(prev => ({ ...prev, [currentLang]: e.target.value }))} className="w-full border border-gray-300 rounded p-3 text-lg focus:outline-none focus:border-black" required={currentLang === 'en'} /></div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">해시태그 <span className="text-blue-500 font-normal">[{currentLang.toUpperCase()}]</span></label>
              <div className="w-full border border-gray-300 rounded p-2 flex flex-wrap gap-2 items-center bg-white focus-within:border-black">
                {(hashtags[currentLang] || []).map((tag, idx) => (<span key={idx} className="bg-gray-100 px-2 py-1 rounded text-sm flex items-center gap-1 border border-gray-200">{tag} <button type="button" onClick={() => removeHashtag(tag)} className="text-gray-400 hover:text-red-500 text-xs">✕</button></span>))}
                <input type="text" value={hashtagInput} onChange={(e) => setHashtagInput(e.target.value)} onKeyDown={handleHashtagKeyDown} className="flex-grow outline-none p-1 text-sm min-w-[300px]" />
              </div>
            </div>
            <fieldset className="space-y-3 rounded border border-gray-200 p-4">
              <legend className="px-2 font-bold">검색 설명과 사진 정보 ({currentLang.toUpperCase()})</legend>
              {([{ key: 'seo_description', label: '기사 요약', max: 300 }, { key: 'image_alt', label: '대표 사진 대체 텍스트', max: 200 }, { key: 'image_caption', label: '대표 사진 캡션', max: 300 }] as const).map(({ key, label, max }) => (
                <label key={key} className="block text-sm font-semibold">{label}
                  <input type="text" maxLength={max} value={editorialSeo[currentLang]?.[key] || ''} onChange={(e) => setEditorialSeo((prev) => ({ ...prev, [currentLang]: { ...prev[currentLang], [key]: e.target.value } }))} className="mt-1 block w-full rounded border border-gray-300 p-2 font-normal" />
                </label>
              ))}
              <label className="block text-sm font-semibold">작성자 공개 프로필 주소 (모든 언어 공통)
                <input type="url" value={authorUrl} onChange={(e) => setAuthorUrl(e.target.value)} className="mt-1 block w-full rounded border border-gray-300 p-2 font-normal" />
              </label>
            </fieldset>
            <div className="border border-gray-300 rounded">
              <div className="flex bg-gray-50 border-b border-gray-300 overflow-x-auto">
                <button type="button" onClick={() => {
                  if (editorMode !== 'general') setContent((previous) => Object.fromEntries(Object.entries(previous).map(([lang, text]) => [lang, normalizeArticleBody(text)])));
                  setEditorMode('general');
                }} className={`px-6 py-3 text-sm font-bold whitespace-nowrap ${editorMode === 'general' ? 'bg-black text-white' : 'text-gray-600 hover:bg-gray-200'}`}>일반 글쓰기</button>
                <button type="button" disabled={isBodyUploading} onClick={() => setEditorMode('html')} className={`px-6 py-3 text-sm font-bold whitespace-nowrap ${editorMode === 'html' ? 'bg-black text-white' : 'text-gray-600 hover:bg-gray-200'}`}>HTML 붙여넣기</button>
                <button type="button" disabled={isBodyUploading} onClick={() => setEditorMode('preview')} className={`px-6 py-3 text-sm font-bold whitespace-nowrap ${editorMode === 'preview' ? 'bg-black text-white' : 'text-gray-600 hover:bg-gray-200'}`}>미리보기</button>
              </div>
              <div className="bg-white min-h-[400px]">
                {editorMode === 'general' && <ArticleEditor key={`${currentLang}-${editorVersion}`} lang={currentLang} value={content[currentLang] || ''} uploadImage={uploadImage} onUploadingChange={setIsBodyUploading} onChange={(html) => setContent((prev) => ({ ...prev, [currentLang]: html }))} />}
                {editorMode === 'html' && <div>
                  <div id="article-paste-help" className="space-y-1 bg-gray-50 p-4 text-sm text-gray-700">
                    <p><strong>HTML:</strong> 기사 HTML 전체를 그대로 붙여넣으세요. 리드문, 소제목, 강조 상자, 형광펜, 사진 설명, 표, 결론이 표준 서식으로 표시됩니다.</p>
                    <p><strong>일반 글:</strong> 첫 문단은 리드문, 마침표 없는 짧은 한 줄은 소제목, 마지막 문단은 결론이 됩니다. 강조 상자는 줄 앞에 <code>&gt;</code>, 형광펜은 <code>==글자==</code>로 표시하세요.</p>
                    <p>사진은 ‘일반 글쓰기’의 이미지 버튼으로 넣을 수 있습니다.</p>
                  </div>
                  <textarea aria-label="기사 본문" aria-describedby="article-paste-help" value={content[currentLang] || ''} onChange={(e) => setContent(prev => ({ ...prev, [currentLang]: e.target.value }))} className="w-full h-96 p-4 font-mono text-sm bg-gray-50 text-gray-800" />
                </div>}
                {editorMode === 'preview' && <div className="h-[600px] overflow-y-auto bg-[#fcfcfc] px-4 py-6">
                  <div lang={currentLang} className="cdb-article-body" dangerouslySetInnerHTML={{ __html: normalizeArticleBody(content[currentLang]) || '<p>미리볼 내용이 없습니다.</p>' }} />
                </div>}
              </div>
            </div>
          </div>
          </div>
          </div>

          <div className="mt-8 border-t pt-6 space-y-8">
            {/* 썸네일 영역 */}
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">메인 썸네일 이미지</label>
              <p className="mb-2 text-xs text-gray-600">기사 내용을 대표하는 사진을 선택하세요. 검색엔진에는 작성자 사진이나 광고 대신 이 사진을 대표 이미지로 전달합니다.</p>
              <div className="space-y-4">
                <div onMouseDownCapture={() => setPasteTarget('thumbnail')} onDragOver={(e) => { e.preventDefault(); setPasteTarget('thumbnail'); }} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0], 'thumbnail'); }} tabIndex={0} className={`relative w-full max-w-md border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center min-h-[120px] ${pasteTarget === 'thumbnail' ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-50 hover:bg-gray-100'}`}>
                  <input type="file" accept=".jpg, .jpeg, .png, .webp" ref={fileInputRef} onChange={(e) => { if(e.target.files?.[0]) handleFileSelect(e.target.files[0], 'thumbnail'); }} className="hidden" />
                  {thumbnailPreview ? (<div className="relative inline-block"><img src={thumbnailPreview} className="max-h-48 object-contain rounded border border-gray-200 shadow-sm" /><button type="button" onClick={handleClearThumbnail} className="absolute -top-3 -right-3 bg-red-500 text-white rounded-full w-8 h-8 font-bold shadow-md">✕</button></div>) : (<label onClick={() => fileInputRef.current?.click()} className="cursor-pointer flex flex-col items-center w-full"><span className="block font-bold text-gray-700 text-base">클릭 또는 <span className="text-blue-600">Ctrl+V</span></span></label>)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 border-t border-gray-200 pt-8">
              
              {/* 프로필 하단 배너 (4:1) */}
              <div className="bg-blue-50 p-6 rounded-lg border border-blue-200 flex flex-col">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-sm font-bold text-gray-800">프로필 하단 배너 <span className="text-xs text-blue-600">(4:1 비율)</span></h3>
                  <label className="flex items-center gap-2 cursor-pointer bg-white px-3 py-1 rounded shadow-sm border border-gray-200">
                    <span className={`text-xs font-bold ${profileBannerVisible ? 'text-green-600' : 'text-gray-400'}`}>{profileBannerVisible ? 'ON' : 'OFF'}</span>
                    <input type="checkbox" checked={profileBannerVisible} onChange={(e) => setProfileBannerVisible(e.target.checked)} className="w-3 h-3"/>
                  </label>
                </div>
                <div className="flex flex-col gap-4">
                  <div onMouseDownCapture={() => setPasteTarget('profile_banner')} onDragOver={(e) => { e.preventDefault(); setPasteTarget('profile_banner'); }} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0], 'profile_banner'); }} onClick={() => profileBannerFileInputRef.current?.click()} className={`w-full aspect-[4/1] rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer relative overflow-hidden group ${pasteTarget === 'profile_banner' ? 'border-blue-500 bg-blue-100' : 'border-gray-300 bg-white hover:bg-gray-50'}`}>
                    <input type="file" accept="image/*" ref={profileBannerFileInputRef} onChange={(e) => { if(e.target.files?.[0]) handleFileSelect(e.target.files[0], 'profile_banner'); }} className="hidden" />
                    {profileBannerPreview || profileBannerUrl ? (
                      <img src={profileBannerPreview || profileBannerUrl} className="w-full h-full object-cover pointer-events-none" />
                    ) : <span className="text-xs text-gray-400 text-center px-2">클릭 또는 <span className="text-blue-600 font-bold">Ctrl+V</span></span>}
                  </div>
                  {(profileBannerPreview || profileBannerUrl) && <button type="button" onClick={handleClearProfileBanner} className="text-xs text-red-500 font-bold text-right w-full">삭제</button>}
                  
                  <div className="mt-2 space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">광고 이동 URL</label>
                      <input type="text" value={profileBannerLink} onChange={(e) => setProfileBannerLink(e.target.value)} placeholder="https://..." className="w-full border border-gray-300 rounded p-2 text-sm focus:outline-none focus:border-black" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">SEO 대체 텍스트 (Alt)</label>
                      <input type="text" value={profileBannerAlt} onChange={(e) => setProfileBannerAlt(e.target.value)} placeholder="예: 여드름 치료 Q&A 확인하기" className="w-full border border-gray-300 rounded p-2 text-sm focus:outline-none focus:border-black" />
                    </div>

                    {/* 💡 텍스트 오버레이 박스 제어 (추가/삭제 및 드래그) */}
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-2">배너 텍스트 오버레이</label>
                      {!profileBannerHasText ? (
                        <button type="button" onClick={() => setProfileBannerHasText(true)} className="px-4 py-2 bg-blue-600 text-white rounded font-bold text-xs hover:bg-blue-700 transition w-full">+ 텍스트 박스 만들기</button>
                      ) : (
                        <div className="space-y-3 bg-white p-4 rounded border border-gray-200 shadow-sm">
                          <div className="flex justify-between items-center">
                            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide">내용 편집 및 위치 조정</span>
                            <button type="button" onClick={() => { if(window.confirm('텍스트 박스를 삭제하시겠습니까?')) { setProfileBannerHasText(false); setProfileBannerText(''); } }} className="px-3 py-1 bg-red-100 text-red-600 rounded font-bold text-xs hover:bg-red-200 transition">🗑 삭제</button>
                          </div>
                          <div className="bg-white rounded border border-gray-300 h-24 mb-2">
                            <ReactQuill theme="snow" value={profileBannerText} onChange={setProfileBannerText} modules={miniModules} className="h-full" />
                          </div>
                          <DraggablePreview 
                            bgUrl={profileBannerPreview || profileBannerUrl} 
                            textHtml={profileBannerText} 
                            aspect={4/1} 
                            x={profileBannerTextX} y={profileBannerTextY} w={profileBannerTextW} h={profileBannerTextH}
                            onPosChange={(nx: number, ny: number) => { setProfileBannerTextX(nx); setProfileBannerTextY(ny); }} 
                            onSizeChange={(nw: number, nh: number) => { setProfileBannerTextW(nw); setProfileBannerTextH(nh); }}
                          />
                          <p className="text-[10px] text-gray-500 leading-tight">상단(회색 바)을 잡아 <b>이동</b>하고, 우측 하단(파란색 원)을 드래그해 <b>크기</b>를 조절하세요.</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 구독 박스 하단 배너 (1:1) */}
              <div className="bg-yellow-50 p-6 rounded-lg border border-yellow-200 flex flex-col">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-sm font-bold text-gray-800">구독 하단 배너 <span className="text-xs text-red-500">(1:1 비율)</span></h3>
                  <label className="flex items-center gap-2 cursor-pointer bg-white px-3 py-1 rounded shadow-sm border border-gray-200">
                    <span className={`text-xs font-bold ${subscribeBannerVisible ? 'text-green-600' : 'text-gray-400'}`}>{subscribeBannerVisible ? 'ON' : 'OFF'}</span>
                    <input type="checkbox" checked={subscribeBannerVisible} onChange={(e) => setSubscribeBannerVisible(e.target.checked)} className="w-3 h-3"/>
                  </label>
                </div>
                <div className="flex flex-col xl:flex-row gap-6">
                  <div className="shrink-0 w-32">
                    <div onMouseDownCapture={() => setPasteTarget('subscribe_banner')} onDragOver={(e) => { e.preventDefault(); setPasteTarget('subscribe_banner'); }} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0], 'subscribe_banner'); }} onClick={() => subscribeBannerFileInputRef.current?.click()} className={`w-32 h-32 rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer relative overflow-hidden group ${pasteTarget === 'subscribe_banner' ? 'border-blue-500 bg-blue-100' : 'border-gray-300 bg-white hover:bg-gray-50'}`}>
                      <input type="file" accept="image/*" ref={subscribeBannerFileInputRef} onChange={(e) => { if(e.target.files?.[0]) handleFileSelect(e.target.files[0], 'subscribe_banner'); }} className="hidden" />
                      {subscribeBannerPreview || subscribeBannerUrl ? (
                        <img src={subscribeBannerPreview || subscribeBannerUrl} className="w-full h-full object-cover pointer-events-none" />
                      ) : <span className="text-xs text-gray-400 text-center px-2">클릭 또는 <span className="text-blue-600 font-bold">Ctrl+V</span></span>}
                    </div>
                    {(subscribeBannerPreview || subscribeBannerUrl) && <button type="button" onClick={handleClearSubscribeBanner} className="text-xs text-red-500 font-bold text-center w-full mt-2">삭제</button>}
                  </div>
                  
                  <div className="flex-1 space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">광고 이동 URL</label>
                      <input type="text" value={subscribeBannerLink} onChange={(e) => setSubscribeBannerLink(e.target.value)} placeholder="https://..." className="w-full border border-gray-300 rounded p-2 text-sm focus:outline-none focus:border-black" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">SEO 대체 텍스트 (Alt)</label>
                      <input type="text" value={subscribeBannerAlt} onChange={(e) => setSubscribeBannerAlt(e.target.value)} placeholder="문장형 제품 설명 및 키워드" className="w-full border border-gray-300 rounded p-2 text-sm focus:outline-none focus:border-black" />
                    </div>

                    {/* 💡 텍스트 오버레이 박스 제어 (추가/삭제 및 드래그) */}
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-2 mt-4">배너 텍스트 오버레이</label>
                      {!subscribeBannerHasText ? (
                        <button type="button" onClick={() => setSubscribeBannerHasText(true)} className="px-4 py-2 bg-yellow-500 text-white rounded font-bold text-xs hover:bg-yellow-600 transition w-full shadow-sm">+ 텍스트 박스 만들기</button>
                      ) : (
                        <div className="space-y-3 bg-white p-4 rounded border border-gray-200 shadow-sm">
                          <div className="flex justify-between items-center">
                            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide">내용 편집 및 위치 조정</span>
                            <button type="button" onClick={() => { if(window.confirm('텍스트 박스를 삭제하시겠습니까?')) { setSubscribeBannerHasText(false); setSubscribeBannerText(''); } }} className="px-3 py-1 bg-red-100 text-red-600 rounded font-bold text-xs hover:bg-red-200 transition">🗑 삭제</button>
                          </div>
                          <div className="bg-white rounded border border-gray-300 h-24 mb-2">
                            <ReactQuill theme="snow" value={subscribeBannerText} onChange={setSubscribeBannerText} modules={miniModules} className="h-full" />
                          </div>
                          <DraggablePreview 
                            bgUrl={subscribeBannerPreview || subscribeBannerUrl} 
                            textHtml={subscribeBannerText} 
                            aspect={1/1} 
                            x={subscribeBannerTextX} y={subscribeBannerTextY} w={subscribeBannerTextW} h={subscribeBannerTextH}
                            onPosChange={(nx: number, ny: number) => { setSubscribeBannerTextX(nx); setSubscribeBannerTextY(ny); }} 
                            onSizeChange={(nw: number, nh: number) => { setSubscribeBannerTextW(nw); setSubscribeBannerTextH(nh); }}
                          />
                          <p className="text-[10px] text-gray-500 leading-tight">상단(회색 바)을 잡아 <b>이동</b>하고, 우측 하단(파란색 원)을 드래그해 <b>크기</b>를 조절하세요.</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>

          <div className="flex justify-end gap-3 pt-6 border-t border-black">
            <button type="button" onClick={(e) => handleSubmit(e, false)} disabled={isSubmitting || isBodyUploading || isTranslating} className="px-6 py-2 bg-gray-200 text-gray-800 font-bold rounded hover:bg-gray-300 transition text-sm">임시 저장</button>
            <button type="button" onClick={(e) => handleSubmit(e, true)} disabled={isSubmitting || isBodyUploading || isTranslating} className="px-6 py-2 bg-black text-white font-bold rounded hover:bg-gray-800 transition text-sm">발행하기</button>
          </div>
        </form>
      </div>

      {cropModal.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg flex flex-col gap-4 shadow-2xl">
            <div><h3 className="text-xl font-bold text-black">이미지 자르기</h3></div>
            <div className="relative w-full h-[50vh] min-h-[300px] bg-gray-100 rounded-lg overflow-hidden border border-gray-200">
              <Cropper 
                image={cropModal.imageSrc} 
                crop={crop} zoom={zoom} 
                aspect={
                  cropModal.target === 'profile_banner' ? 4 / 1 :
                  cropModal.target === 'subscribe_banner' ? 1 / 1 : 
                  3 / 4
                } 
                onCropChange={setCrop} onCropComplete={(_, px) => setCroppedAreaPixels(px)} onZoomChange={setZoom} 
              />
            </div>
            <div className="flex justify-end gap-3 mt-4"><button onClick={() => setCropModal({ isOpen: false, imageSrc: '', target: null })} className="px-6 py-2.5 border rounded font-bold">취소</button><button onClick={handleCropSave} className="px-6 py-2.5 bg-blue-700 text-white rounded font-bold">적용하기</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WriteArticlePage() {
  return <Suspense fallback={<div className="text-center p-10">로딩 중...</div>}><WriteArticleForm /></Suspense>;
}

