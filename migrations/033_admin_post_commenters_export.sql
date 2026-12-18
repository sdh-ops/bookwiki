-- ============================================================
-- 033. 관리자: 모집글 댓글 작성자 내려받기
--
-- 배경 (2026-12-18): 특강 모집글에서 「회원이면서 댓글 단 사람」에게 문자를 보내려고
-- 회원관리 화면을 복사해 맞춰 봤는데, 마지막에 가입한 사람들이 빠졌다.
-- 글 하나의 댓글 작성자를 한 사람 한 줄로 바로 내려받게 한다(신청은 구글 폼 — 아이디·이메일로 대조).
--
-- 보안: 031 의 bw_admin_account_directory 와 같은 방식 — SECURITY DEFINER 안에서
--       bw_admins 를 확인한다. 버튼을 숨기는 것만으로는 막히지 않는다. anon 은 실행 불가.
-- 결과는 JSONB 한 덩어리로 돌려준다(행 집합이면 PostgREST 1,000행 제한에 걸린다).
--
-- 적용: Supabase 대시보드 SQL Editor 에 이 파일 전체를 붙여 넣는다. 여러 번 돌려도 된다.
-- ============================================================

CREATE OR REPLACE FUNCTION public.bw_admin_post_commenters(p_post_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_author UUID;
  v_rows JSONB;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.bw_admins WHERE email = (auth.jwt() ->> 'email')
  ) THEN
    RAISE EXCEPTION '관리자만 조회할 수 있습니다.';
  END IF;

  SELECT user_id INTO v_author FROM public.bw_posts WHERE id = p_post_id;

  WITH c AS (
    SELECT
      coalesce(cm.user_id::text, 'guest:' || coalesce(cm.author, '')) AS person_key,
      cm.user_id, cm.author, cm.content, cm.created_at
    FROM public.bw_comments cm
    WHERE cm.post_id = p_post_id
      AND coalesce(cm.is_deleted, false) = false
  ),
  people AS (
    SELECT
      person_key,
      max(user_id::text)::uuid                     AS user_id,
      (array_agg(author  ORDER BY created_at))[1]  AS author,
      (array_agg(content ORDER BY created_at))[1]  AS first_content,
      min(created_at)                              AS first_comment_at,
      max(created_at)                              AS last_comment_at,
      count(*)                                     AS comment_count
    FROM c
    GROUP BY person_key
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'is_member',        p.user_id IS NOT NULL,
      'username',         u.username,
      'email',            u.email,
      'nickname',         coalesce(pr.nickname, p.author),
      'comment_count',    p.comment_count,
      'first_comment_at', p.first_comment_at,
      'last_comment_at',  p.last_comment_at,
      'first_comment',    p.first_content,
      'joined_at',        pr.created_at
    ) ORDER BY p.first_comment_at), '[]'::jsonb)
  INTO v_rows
  FROM people p
  LEFT JOIN public.bw_usernames u ON u.id = p.user_id
  LEFT JOIN public.profiles pr    ON pr.id = p.user_id
  WHERE (p.user_id IS NULL OR p.user_id IS DISTINCT FROM v_author)
    AND NOT EXISTS (SELECT 1 FROM public.bw_admins ad WHERE ad.email = u.email);

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_admin_post_commenters(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_admin_post_commenters(UUID) TO authenticated;

-- 점검: anon 이 실행할 수 없어야 한다(false 가 정상)
SELECT has_function_privilege('anon', 'public.bw_admin_post_commenters(uuid)', 'EXECUTE') AS anon_can_execute;
