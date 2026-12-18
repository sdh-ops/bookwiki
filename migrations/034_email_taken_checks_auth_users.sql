-- ============================================================
-- 034. 이메일 중복 확인·관리자 회원 이메일을 로그인 계정 원장(auth.users)에서 본다
--
-- 배경 (2026-12-18): 회원가입에서 이메일 「사용가능」이 떴는데 가입은
-- 「이미 가입된 이메일이거나 유효하지 않은 형식」으로 막혔다.
--   - 중복 확인(bw_email_taken)은 아이디 장부(bw_usernames)만 봤고,
--   - 가입(supabase.auth.signUp)은 로그인 계정 원장(auth.users)이 막는다.
--   - 장부에는 가입 때 아이디를 같이 넘긴 계정만 들어간다(014 트리거).
--     2026-03-09~16 에 만든 16개 계정은 원장에만 있고 장부에는 없다.
-- 같은 이유로 관리자 회원 목록·엑셀에서 이 계정들의 이메일이 「알 수 없음」으로 나왔다.
--
-- 보안: 이메일이 있는지 없는지만 알려 주던 기존 함수와 공개 범위가 같다(anon 실행 그대로).
--       관리자 사전은 031 과 같이 함수 안에서 bw_admins 를 확인한다.
-- 적용: Supabase 대시보드 SQL Editor 에 이 파일 전체를 붙여 넣는다. 여러 번 돌려도 된다.
-- ============================================================

-- 1. 이메일 중복 확인 — 장부 또는 원장에 있으면 이미 가입된 것
CREATE OR REPLACE FUNCTION public.bw_email_taken(p_email TEXT)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bw_usernames WHERE email = lower(btrim(p_email))
  ) OR EXISTS (
    SELECT 1 FROM auth.users WHERE lower(email) = lower(btrim(p_email))
  );
$$;

REVOKE ALL ON FUNCTION public.bw_email_taken(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_email_taken(TEXT) TO anon, authenticated;

-- 2. 관리자 회원 목록용 id→아이디·이메일 사전 — 원장 기준(아이디 없는 계정도 이메일이 나온다)
CREATE OR REPLACE FUNCTION public.bw_admin_account_directory()
RETURNS TABLE (id UUID, username TEXT, email TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- 결과 열 이름(email)과 겹치지 않게 별칭을 붙인다(plpgsql 은 겹치면 「ambiguous」로 멈춘다)
  IF NOT EXISTS (
    SELECT 1 FROM public.bw_admins a WHERE a.email = (auth.jwt() ->> 'email')
  ) THEN
    RAISE EXCEPTION '관리자만 조회할 수 있습니다.';
  END IF;

  RETURN QUERY
    SELECT u.id, b.username::TEXT, coalesce(b.email, lower(u.email))::TEXT
    FROM auth.users u
    LEFT JOIN public.bw_usernames b ON b.id = u.id;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_admin_account_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_admin_account_directory() TO authenticated;

-- 3. 점검 — 첫 줄 true(이미 있는 이메일), 둘째 줄 false(없는 이메일)가 정상
SELECT public.bw_email_taken((SELECT email FROM auth.users u
                              WHERE NOT EXISTS (SELECT 1 FROM public.bw_usernames b WHERE b.id = u.id)
                              ORDER BY created_at LIMIT 1)) AS orphan_email_taken,
       public.bw_email_taken('no-such-user-' || gen_random_uuid() || '@example.invalid') AS random_email_taken;
