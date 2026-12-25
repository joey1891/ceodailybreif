# CEO Daily Brief 변경 및 배포 안내

## 구조와 변경 위치

| 기능 | 코드 | 동작 |
| --- | --- | --- |
| 홈 1면 | `app/page.tsx`, `components/HomeStoryCard.tsx`, `components/MoreStories.tsx`, `app/home-actions.ts` | 기존 1면 기사와 `LATEST`를 유지합니다. `LATEST` 위 기사 열에서 `MORE`를 누르면 썸네일과 제목 카드가 추가됩니다. 640px 이상은 2열 × 3줄, 그 미만은 1열 × 3줄입니다. 마지막 묶음에는 남은 카드만 표시합니다. |
| 우측 광고 | `components/AdSlot.tsx`, `app/page.tsx` | 세로 광고 컨테이너는 600px이며 기사 열이 늘어나도 광고가 늘어나거나 반복되지 않습니다. |
| 헤드라인 관리 | `app/admin/headlines/page.tsx`, `lib/headlines.ts` | 톱기사 1칸과 기본 서브 6칸을 유지합니다. 서브 7~12는 더보기에서 우선 배치하고, 그 뒤에는 1면 기본·우선 배치와 중복되지 않는 공개 최신 기사를 이어서 가져옵니다. |
| 기사 작성과 본문 | `app/admin/write/page.tsx`, `app/article/ArticleClient.tsx`, `lib/article-body.ts`, `app/article-body.css` | `본문 붙여넣기`에 일반 텍스트 또는 HTML을 넣고 `미리보기`에서 확인합니다. 소제목, 목록, 인용문, 표, 공개 이미지 URL 등은 유지하고 문서의 스타일·임베드와 인라인 서식은 적용하지 않습니다. 공통 스타일은 `app/article-body.css`에서 수정합니다. 기존 기사 DB를 일괄 수정하지는 않으나 공개 화면에는 공통 스타일이 적용되므로, 별도 디자인이나 삽입물을 썼던 기존 기사는 스테이징에서 확인하세요. |
| 검색 | `app/news/page.tsx`, `app/article/[id]/page.tsx` | 사이트 자체 검색은 발행 기사 데이터를 다시 읽어 제목 오른쪽에 대표 이미지를 표시합니다. 구글에는 우선 대표 이미지, 없으면 공개 본문 이미지가 있으면 이를 `NewsArticle`, `primaryImageOfPage`, `og:image`에 전달합니다. 구글 웹검색에 실제 이미지가 표시되는지는 구글이 결정합니다. |

## 배포 전 확인 순서

1. `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_ANON_KEY`를 배포 환경에 지정합니다. `npm ci`와 `npm run build`로 설치와 빌드를 확인합니다. 이 프로젝트의 기존 웹훅을 빌드할 때는 `RESEND_API_KEY` 및 `SUPABASE_SERVICE_ROLE_KEY`가 필요합니다. 서버 전용 키를 공개 환경 변수로 옮기지 마세요.
2. 운영과 동일한 **스테이징** Supabase에서 `public.headlines.position`이 `SUB_7`~`SUB_12`를 허용하는지 확인합니다. `position`에 기존의 고유 키가 필요하고, 선택 해제는 `article_id = NULL`로 저장합니다. 열이 체크 제약 또는 열거형으로 제한되었거나 `article_id`가 필수라면 현재 스키마에 맞춰 먼저 수정해야 합니다. 압축 원본에 실제 제약과 정책이 없어서 운영용 마이그레이션을 추정해 적용하지 않았습니다.

   아래 조회는 테이블을 변경하지 않습니다.

   ```sql
   SELECT column_name, data_type, udt_name, is_nullable
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'headlines'
     AND column_name IN ('position', 'article_id');

   SELECT conname, pg_get_constraintdef(oid) AS definition
   FROM pg_constraint
   WHERE conrelid = 'public.headlines'::regclass;
   ```

3. 관리자 계정으로 `SUB_7` 및 `SUB_12`를 지정·해제하고, 비로그인 방문자는 공개 기사만 볼 수 있는지 확인합니다. 기존 관리자 인증과 데이터베이스 행 수준 보안 정책은 그대로 사용합니다. 캐시가 갱신된 뒤 홈의 `MORE`를 데스크톱과 휴대전화에서 눌러 순서와 광고 높이를 확인합니다.
4. 대표 이미지가 있는 공개 기사에서 이미지 주소가 비로그인 상태에서도 열리는지 확인합니다. 배포 후 [구조화 데이터 공식 가이드](https://developers.google.com/search/docs/appearance/structured-data/article)와 [검색 이미지 공식 가이드](https://developers.google.com/search/docs/appearance/google-images)를 참고하고, 구글 검색 콘솔의 주소 검사에서 대표 기사 재색인을 요청하세요.
