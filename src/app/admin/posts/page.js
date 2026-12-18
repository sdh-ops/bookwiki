"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { exportPostCommenters } from "@/components/post/AdminPostTools";
import { kstDateLabel, shortWithWeekday } from "@/lib/date";
import { isJobPinned, daysUntilDeadline, daysSinceUpload, OPEN_ENDED_PIN_DAYS } from "@/lib/jobPin";
import { refreshPostCache } from "@/lib/postCache";
import Link from "@/components/AppLink";

// 구인 글의 마감일 칸 — 직접 작성글은 이 기한이 지나면 1페이지 고정에서 내려간다(lib/jobPin)
function JobDeadline({ post }) {
    if (post.board_type !== "job") return <span className="text-gray-300">-</span>;
    if (post.deadline) {
        const left = daysUntilDeadline(post.deadline);
        const tag = left > 0 ? `D-${left}` : left === 0 ? "오늘" : "지남";
        return (
            <span className={left < 0 ? "text-gray-400" : "text-gray-700"}>
                {shortWithWeekday(post.deadline)} <span className={left < 0 ? "" : "text-red-600 font-bold"}>{tag}</span>
            </span>
        );
    }
    const days = daysSinceUpload(post.created_at);
    return (
        <span className={days > OPEN_ENDED_PIN_DAYS ? "text-gray-400" : "text-gray-700"} title={`충원시 글은 올린 날부터 ${OPEN_ENDED_PIN_DAYS}일까지 고정`}>
            충원시 · D+{days}
        </span>
    );
}

// 상태 배지 — 기한 지난 구인 직접 작성글은 「기한 지남」(고정에서 내려가 일반 목록에 섞여 있다)
function StatusBadge({ post }) {
    if (post.is_notice) return <span className="text-[10px] bg-blue-500 text-white px-1.5 py-0.5 rounded font-bold">공지</span>;
    if (post.is_auto) return <span className="text-[10px] bg-gray-400 text-white px-1.5 py-0.5 rounded">자동</span>;
    if (post.board_type === "job" && !isJobPinned(post)) {
        return <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded whitespace-nowrap">기한 지남</span>;
    }
    return <span className="text-[10px] bg-green-500 text-white px-1.5 py-0.5 rounded">직접</span>;
}

const boardTypeNames = {
    job: "구인구직",
    support: "지원사업",
    free: "자유게시판",
    ai: "AI허브",
};

export default function AdminPostsPage() {
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState("all"); // all, notice, normal
    const [boardFilter, setBoardFilter] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [user, setUser] = useState(null);

    const fetchPosts = async () => {
        setLoading(true);

        // Get current user
        const { data: { user: currentUser } } = await supabase.auth.getUser();
        setUser(currentUser);

        let query = supabase
            .from("bw_posts")
            .select("id, title, author, board_type, is_notice, is_auto, created_at, view_count, deadline")
            .eq("is_deleted", false)
            .order("created_at", { ascending: false })
            .limit(100);

        if (filter === "notice") {
            query = query.eq("is_notice", true);
        } else if (filter === "normal") {
            query = query.eq("is_notice", false);
        }

        if (boardFilter !== "all") {
            query = query.eq("board_type", boardFilter);
        }

        const { data, error } = await query;
        if (!error && data) {
            setPosts(data);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchPosts();
    }, [filter, boardFilter]);

    const toggleNotice = async (postId, currentStatus) => {
        const { error } = await supabase
            .from("bw_posts")
            .update({ is_notice: !currentStatus })
            .eq("id", postId);

        if (error) {
            alert("공지 설정 실패: " + error.message);
        } else {
            // Update local state
            setPosts(posts.map(p =>
                p.id === postId ? { ...p, is_notice: !currentStatus } : p
            ));
        }
    };

    const toggleAutoStatus = async (postId, currentAutoStatus) => {
        const { error } = await supabase
            .from("bw_posts")
            .update({ is_auto: !currentAutoStatus })
            .eq("id", postId);

        if (error) {
            alert("상태 변경 실패: " + error.message);
        } else {
            setPosts(posts.map(p =>
                p.id === postId ? { ...p, is_auto: !currentAutoStatus } : p
            ));
        }
    };

    const deletePost = async (postId) => {
        if (!confirm("정말 삭제하시겠습니까?")) return;

        // Soft delete - mark as deleted
        const { error } = await supabase
            .from("bw_posts")
            .update({
                is_deleted: true,
                deleted_at: new Date().toISOString(),
                deleted_by: user?.email || "unknown"
            })
            .eq("id", postId);

        if (error) {
            alert("삭제 실패: " + error.message);
        } else {
            await refreshPostCache(postId);
            alert("삭제되었습니다.");
            setPosts(posts.filter(p => p.id !== postId));
        }
    };

    const filteredPosts = posts.filter(post => {
        if (!searchQuery) return true;
        return post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
               post.author.toLowerCase().includes(searchQuery.toLowerCase());
    });

    return (
        <div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
                <h2 className="text-xl md:text-2xl font-bold text-gray-800">게시물 관리</h2>
                <div className="w-full sm:w-auto">
                    <input
                        type="text"
                        placeholder="제목 또는 작성자 검색..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full sm:w-48 px-3 py-2 border border-gray-200 rounded text-sm"
                    />
                </div>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 mb-6">
                <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs sm:text-sm text-gray-500">상태:</span>
                    {[
                        { id: "all", name: "전체" },
                        { id: "notice", name: "공지만" },
                        { id: "normal", name: "일반만" },
                    ].map((f) => (
                        <button
                            key={f.id}
                            onClick={() => setFilter(f.id)}
                            className={`px-2 sm:px-3 py-1 sm:py-1.5 text-xs rounded ${
                                filter === f.id
                                    ? "bg-[#355E3B] text-white"
                                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                        >
                            {f.name}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs sm:text-sm text-gray-500">게시판:</span>
                    {[
                        { id: "all", name: "전체" },
                        { id: "free", name: "자유" },
                        { id: "job", name: "구인" },
                        { id: "support", name: "지원" },
                    ].map((f) => (
                        <button
                            key={f.id}
                            onClick={() => setBoardFilter(f.id)}
                            className={`px-2 sm:px-3 py-1 sm:py-1.5 text-xs rounded ${
                                boardFilter === f.id
                                    ? "bg-[#355E3B] text-white"
                                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                        >
                            {f.name}
                        </button>
                    ))}
                </div>
            </div>

            {/* Posts Table */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                    {/* Mobile Card View */}
                    <div className="sm:hidden divide-y divide-gray-100">
                        {loading ? (
                            <div className="px-4 py-8 text-center text-gray-400">로딩 중...</div>
                        ) : filteredPosts.length === 0 ? (
                            <div className="px-4 py-8 text-center text-gray-400">게시물이 없습니다.</div>
                        ) : (
                            filteredPosts.map((post) => (
                                <div key={post.id} className={`p-4 ${post.is_notice ? 'bg-blue-50' : ''}`}>
                                    <div className="flex items-start justify-between gap-2 mb-2">
                                        <div className="flex items-center gap-2">
                                            <StatusBadge post={post} />
                                            <span className="text-[10px] text-gray-400">{boardTypeNames[post.board_type]}</span>
                                        </div>
                                        <span className="text-[10px] text-gray-400">{kstDateLabel(post.created_at)}</span>
                                    </div>
                                    <Link href={`/post/${post.id}`} className="text-sm text-gray-800 hover:text-[#355E3B] font-medium block mb-2">
                                        {post.title.length > 35 ? post.title.substring(0, 35) + "..." : post.title}
                                    </Link>
                                    {post.board_type === "job" && (
                                        <div className="text-[11px] mb-2">
                                            <span className="text-gray-400">마감 </span>
                                            <JobDeadline post={post} />
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] text-gray-500">{post.author} · 조회 {post.view_count || 0}</span>
                                        <div className="flex gap-1">
                                            <button
                                                onClick={() => toggleNotice(post.id, post.is_notice)}
                                                className={`px-2 py-1 text-[10px] rounded ${
                                                    post.is_notice
                                                        ? "bg-yellow-100 text-yellow-700"
                                                        : "bg-blue-100 text-blue-700"
                                                }`}
                                            >
                                                {post.is_notice ? "해제" : "공지"}
                                            </button>
                                            <button
                                                onClick={() => toggleAutoStatus(post.id, post.is_auto)}
                                                className={`px-2 py-1 text-[10px] rounded ${
                                                    post.is_auto
                                                        ? "bg-green-100 text-green-700"
                                                        : "bg-gray-100 text-gray-700"
                                                }`}
                                            >
                                                {post.is_auto ? "직접 전환" : "자동 전환"}
                                            </button>
                                            <button
                                                onClick={() => deletePost(post.id)}
                                                className="px-2 py-1 text-[10px] rounded bg-red-100 text-red-700"
                                            >
                                                삭제
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {/* Desktop Table View */}
                    <table className="hidden sm:table w-full text-left text-sm">
                        <thead className="bg-gray-50 text-gray-500 text-xs font-bold">
                            <tr>
                                <th className="px-3 md:px-4 py-3 w-14">상태</th>
                                <th className="px-3 md:px-4 py-3">제목</th>
                                <th className="px-3 md:px-4 py-3 w-20 hidden md:table-cell">게시판</th>
                                <th className="px-3 md:px-4 py-3 w-20 hidden lg:table-cell">작성자</th>
                                <th className="px-3 md:px-4 py-3 w-16 text-center hidden lg:table-cell">조회</th>
                                <th className="px-3 md:px-4 py-3 w-24 text-center">작성일</th>
                                <th className="px-3 md:px-4 py-3 w-32 text-center whitespace-nowrap">마감일</th>
                                <th className="px-3 md:px-4 py-3 w-36 text-center">관리</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr>
                                    <td colSpan="8" className="px-4 py-8 text-center text-gray-400">
                                        로딩 중...
                                    </td>
                                </tr>
                            ) : filteredPosts.length === 0 ? (
                                <tr>
                                    <td colSpan="8" className="px-4 py-8 text-center text-gray-400">
                                        게시물이 없습니다.
                                    </td>
                                </tr>
                            ) : (
                                filteredPosts.map((post) => (
                                    <tr key={post.id} className={`hover:bg-gray-50 ${post.is_notice ? 'bg-blue-50' : ''}`}>
                                        <td className="px-3 md:px-4 py-3">
                                            <StatusBadge post={post} />
                                        </td>
                                        <td className="px-3 md:px-4 py-3">
                                            <Link href={`/post/${post.id}`} className="text-gray-800 hover:text-[#355E3B] font-medium text-xs md:text-sm">
                                                {post.title.length > 30 ? post.title.substring(0, 30) + "..." : post.title}
                                            </Link>
                                        </td>
                                        <td className="px-3 md:px-4 py-3 text-xs text-gray-500 hidden md:table-cell">
                                            {boardTypeNames[post.board_type] || post.board_type}
                                        </td>
                                        <td className="px-3 md:px-4 py-3 text-xs text-gray-600 hidden lg:table-cell">{post.author}</td>
                                        <td className="px-3 md:px-4 py-3 text-xs text-gray-400 text-center hidden lg:table-cell">{post.view_count || 0}</td>
                                        <td className="px-3 md:px-4 py-3 text-xs text-gray-400 text-center">
                                            {kstDateLabel(post.created_at)}
                                        </td>
                                        <td className="px-3 md:px-4 py-3 text-xs text-center whitespace-nowrap">
                                            <JobDeadline post={post} />
                                        </td>
                                        <td className="px-3 md:px-4 py-3 text-center">
                                            <div className="flex gap-1 justify-center">
                                                <button
                                                    onClick={() => toggleNotice(post.id, post.is_notice)}
                                                    className={`px-1.5 py-1 text-[10px] rounded ${
                                                        post.is_notice
                                                            ? "bg-yellow-100 text-yellow-700 hover:bg-yellow-200"
                                                            : "bg-blue-100 text-blue-700 hover:bg-blue-200"
                                                    }`}
                                                >
                                                    {post.is_notice ? "해제" : "공지"}
                                                </button>
                                                <button
                                                    onClick={() => toggleAutoStatus(post.id, post.is_auto)}
                                                    className={`px-1.5 py-1 text-[10px] rounded ${
                                                        post.is_auto
                                                            ? "bg-green-100 text-green-700 hover:bg-green-200"
                                                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                                    }`}
                                                >
                                                    {post.is_auto ? "직접" : "자동"}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => exportPostCommenters(post)}
                                                    title="댓글 작성자 엑셀(CSV) 내려받기"
                                                    className="px-1.5 py-1 text-[10px] rounded bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                                >
                                                    명단
                                                </button>
                                                <button
                                                    onClick={() => deletePost(post.id)}
                                                    className="px-1.5 py-1 text-[10px] rounded bg-red-100 text-red-700 hover:bg-red-200"
                                                >
                                                    삭제
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <p className="mt-4 text-xs text-gray-400">
                최근 100개 게시물만 표시됩니다. 더 많은 게시물을 보려면 필터를 사용하세요.
            </p>
        </div>
    );
}
