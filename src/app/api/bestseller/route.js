import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";

// 서버 사이드에서 Supabase 직접 접근
const getSupabase = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

// 날짜+카테고리 조합별로 1시간 캐싱 (베스트셀러는 하루 1회 업데이트)
const fetchBestsellerData = unstable_cache(
  async (category, date) => {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("bw_bestseller_snapshots")
      .select(`
        rank,
        rank_change,
        sales_point,
        platform,
        snapshot_date,
        is_ebook,
        bw_books!inner (
          id,
          isbn,
          title,
          author,
          publisher,
          cover_url,
          description,
          pub_date
        )
      `)
      .eq("period_type", "daily")
      .eq("common_category", category)
      .eq("snapshot_date", date)
      .order("rank", { ascending: true });

    if (error) throw new Error(error.message);
    return data || [];
  },
  // keyParts 버전: revalidate:false 로 영구 캐시된 옛 엔트리는 배포해도
  // 자동으로 안 지워지므로(키 동일 시 잔존), 버전 접미사를 올려 강제 무효화한다.
  ["bestseller-snapshots", "v2"],
  // 베스트셀러는 하루 1회(+수동 재실행) 갱신되므로 30분마다 캐시 만료.
  // 주의: revalidate:false 는 "비활성화"가 아니라 "영구 캐시"라 DB가 갱신돼도
  // 옛 응답을 계속 반환하므로 사용 금지.
  { revalidate: 1800 }
);

// 그날 순위가 아직 없을 때(수집 전) 그 날짜 이하에서 가장 최근 수집일.
// 수집은 매일 아침 「어제」 날짜로 들어오는데 GitHub 예약 실행이 몇 시간씩 밀려,
// 화면 기본값(어제)이 오전 내내 빈 칸이었다.
const fetchLatestSnapshotDate = unstable_cache(
  async (category, date) => {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("bw_bestseller_snapshots")
      .select("snapshot_date")
      .eq("period_type", "daily")
      .eq("common_category", category)
      .lte("snapshot_date", date)
      .order("snapshot_date", { ascending: false })
      .limit(1);

    if (error) throw new Error(error.message);
    return data?.[0]?.snapshot_date ?? null;
  },
  ["bestseller-latest-date", "v1"],
  { revalidate: 600 }
);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") || "종합";
  const date = searchParams.get("date");
  // fallback=1 이면 그날이 비었을 때 가장 최근 수집일 순위를 대신 준다
  const allowFallback = searchParams.get("fallback") === "1";

  if (!date || !DATE_PATTERN.test(date)) {
    return NextResponse.json({ error: "date 파라미터(YYYY-MM-DD)가 필요합니다" }, { status: 400 });
  }

  try {
    let servedDate = date;
    let data = await fetchBestsellerData(category, date);

    if (data.length === 0 && allowFallback) {
      const latest = await fetchLatestSnapshotDate(category, date);
      if (latest && latest !== date) {
        data = await fetchBestsellerData(category, latest);
        servedDate = latest;
      }
    }

    // 빈 응답·대체 응답은 곧 바뀐다(수집이 들어오면) — CDN 에 오래 두지 않는다
    const isProvisional = data.length === 0 || servedDate !== date;
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": isProvisional
          ? "public, s-maxage=300, stale-while-revalidate=600"
          : "public, s-maxage=1800, stale-while-revalidate=86400",
        "X-Snapshot-Date": servedDate,
      },
    });
  } catch (error) {
    console.error("[api/bestseller]", category, date, error);
    return NextResponse.json({ error: "베스트셀러를 불러오지 못했습니다" }, { status: 500 });
  }
}
