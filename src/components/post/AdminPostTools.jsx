"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { kstDateLabel, kstDateTimeLabel } from "@/lib/date";
import { toast } from "@/lib/notify";
import { toCsv, downloadCsv } from "@/lib/csv";

/**
 * 글 상세의 운영자 도구 — 관리자에게만 그린다.
 * 그려지지 않더라도 서버 함수(bw_admin_post_commenters)가 관리자인지 다시 확인한다.
 *
 * 댓글 작성자 내려받기: 댓글 단 사람을 한 사람 한 줄로(같은 사람 댓글 여러 개 = 1줄, 「댓글 수」로).
 * 운영자·글쓴이는 빠지고, 지운 댓글은 세지 않는다.
 * 신청은 구글 폼으로 받으므로, 폼 응답과 아이디·이메일로 맞춰 보게 열을 둔다.
 */

const COMMENTER_COLUMNS = [
  { label: "순번", value: (_r, i) => i + 1 },
  { label: "구분", value: (r) => (r.is_member ? "회원" : "비회원") },
  { label: "아이디", value: (r) => r.username },
  { label: "닉네임", value: (r) => r.nickname },
  { label: "이메일", value: (r) => r.email },
  { label: "첫 댓글 시각", value: (r) => (r.first_comment_at ? kstDateTimeLabel(r.first_comment_at) : "") },
  { label: "마지막 댓글 시각", value: (r) => (r.last_comment_at ? kstDateTimeLabel(r.last_comment_at) : "") },
  { label: "댓글 수", value: (r) => r.comment_count },
  { label: "첫 댓글 내용", value: (r) => r.first_comment },
  { label: "회원 가입일", value: (r) => (r.joined_at ? kstDateLabel(r.joined_at) : "") },
  { label: "문자 발송", value: () => "" },
  { label: "참석", value: () => "" },
];

/** 글 하나의 댓글 작성자를 CSV 로 내려받는다. 관리자 게시물 목록도 이걸 쓴다. */
export async function exportPostCommenters(post) {
  const { data, error } = await supabase.rpc("bw_admin_post_commenters", { p_post_id: post.id });
  if (error) {
    const message =
      error.code === "PGRST202"
        ? "DB 준비가 아직 안 됐습니다. migrations/033 을 먼저 적용해 주세요."
        : error.message || "내려받지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    toast(message, "error");
    return;
  }
  const rows = Array.isArray(data) ? data : [];
  if (rows.length === 0) {
    toast("아직 댓글을 단 사람이 없습니다.", "error");
    return;
  }
  const today = kstDateLabel(new Date().toISOString());
  downloadCsv(`${post.title}_댓글작성자_${today}`, toCsv(COMMENTER_COLUMNS, rows));
  const members = rows.filter((r) => r.is_member).length;
  toast(`${rows.length.toLocaleString()}명(회원 ${members.toLocaleString()}명)을 엑셀(CSV)로 내려받았습니다.`);
}

export default function AdminPostTools({ post }) {
  const [exporting, setExporting] = useState(false);

  const onExport = async () => {
    setExporting(true);
    await exportPostCommenters(post);
    setExporting(false);
  };

  return (
    <section aria-label="운영자 도구" className="my-6 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-gray-500 mr-1">운영자 도구</span>
        <button
          type="button"
          onClick={onExport}
          disabled={exporting}
          className="min-h-9 px-3 rounded-md border border-[#355E3B]/40 bg-white text-xs font-bold text-[#355E3B] hover:bg-gray-50 transition disabled:opacity-50"
        >
          {exporting ? "준비 중..." : "⬇ 댓글 작성자 엑셀"}
        </button>
        <span className="text-xs text-gray-500">한 사람 한 줄 · 운영자·글쓴이 제외 · 지운 댓글 제외</span>
      </div>
    </section>
  );
}
