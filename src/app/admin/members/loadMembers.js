import { supabase } from "@/lib/supabase";
import { kstDateTimeLabel } from "@/lib/date";

/**
 * 관리자 회원 목록 불러오기.
 *
 * Supabase 는 한 번 조회에 최대 1,000행만 돌려주고 나머지는 오류 없이 버린다.
 * 예전 화면은 회원·댓글·글을 한 번씩만 불러서, 1,000명을 넘긴 뒤 가입한 회원이
 * 목록에서 통째로 빠졌다(2026-12-18 특강 문자 누락). 그래서 1,000행씩 끝까지 읽는다.
 */
const PAGE = 1000;

async function fetchAll(makeQuery, label) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await makeQuery().range(from, from + PAGE - 1);
    if (error) throw new Error(`${label}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

function track(map, key, date) {
  const entry = map.get(key) || { posts: 0, comments: 0, first: null, last: null };
  if (date) {
    const t = new Date(date).getTime();
    if (entry.first === null || t < entry.first) entry.first = t;
    if (entry.last === null || t > entry.last) entry.last = t;
  }
  map.set(key, entry);
  return entry;
}

const keyOf = (row) => row.user_id || `guest_${row.author}`;
const iso = (t) => (t === null ? null : new Date(t).toISOString());

export async function loadMembers() {
  const [profiles, admins, accounts, posts, comments] = await Promise.all([
    fetchAll(() => supabase.from("profiles").select("id, nickname, created_at").order("id"), "회원"),
    fetchAll(() => supabase.from("bw_admins").select("email").order("email"), "운영자"),
    fetchAll(() => supabase.rpc("bw_admin_account_directory").order("id"), "아이디·이메일"),
    fetchAll(() => supabase.from("bw_posts").select("id, user_id, author, created_at").order("id"), "글"),
    fetchAll(() => supabase.from("bw_comments").select("id, user_id, author, created_at").order("id"), "댓글"),
  ]);

  const adminEmails = new Set(admins.map((a) => a.email));
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const activity = new Map();
  posts.forEach((p) => {
    track(activity, keyOf(p), p.created_at).posts += 1;
  });
  comments.forEach((c) => {
    track(activity, keyOf(c), c.created_at).comments += 1;
  });

  const list = [];
  profiles.forEach((p) => {
    const account = accountById.get(p.id);
    const email = account?.email || "알 수 없음";
    if (adminEmails.has(email)) return;
    const a = activity.get(p.id);
    list.push({
      id: p.id,
      username: account?.username || "",
      email,
      nickname: p.nickname || "N/A",
      role: "회원",
      joinDate: p.created_at,
      postCount: a?.posts || 0,
      commentCount: a?.comments || 0,
      lastVisit: iso(a?.last ?? null),
      isGuest: false,
    });
  });

  activity.forEach((a, key) => {
    if (!key.startsWith("guest_")) return;
    list.push({
      id: key,
      username: "",
      email: "비회원",
      nickname: key.slice("guest_".length),
      role: "비회원",
      joinDate: iso(a.first),
      postCount: a.posts,
      commentCount: a.comments,
      lastVisit: iso(a.last),
      isGuest: true,
    });
  });

  return list;
}

/** 엑셀 내려받기 열 — 화면에 걸린 검색·필터·정렬 그대로 나간다. */
export const MEMBER_EXPORT_COLUMNS = [
  { label: "순번", value: (_m, i) => i + 1 },
  { label: "구분", value: (m) => m.role },
  { label: "아이디", value: (m) => m.username },
  { label: "이메일", value: (m) => (m.isGuest ? "" : m.email) },
  { label: "닉네임", value: (m) => m.nickname },
  { label: "가입(첫 활동)", value: (m) => (m.joinDate ? kstDateTimeLabel(m.joinDate) : "") },
  { label: "글 수", value: (m) => m.postCount },
  { label: "댓글 수", value: (m) => m.commentCount },
  { label: "최근 활동", value: (m) => (m.lastVisit ? kstDateTimeLabel(m.lastVisit) : "") },
];
