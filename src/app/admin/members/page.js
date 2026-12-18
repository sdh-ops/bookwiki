"use client";

import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { kstDateLabel, kstDateTimeLabel } from "@/lib/date";
import { toast } from "@/lib/notify";
import { toCsv, downloadCsv } from "@/lib/csv";
import { loadMembers, MEMBER_EXPORT_COLUMNS } from "./loadMembers";

export default function AdminMembersPage() {
    const [members, setMembers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [roleFilter, setRoleFilter] = useState("all");
    const [sortConfig, setSortConfig] = useState({ key: 'joinDate', direction: 'desc' });
    const [editingId, setEditingId] = useState(null);
    const [newNickname, setNewNickname] = useState("");

    useEffect(() => {
        fetchMembers();
    }, []);

    async function fetchMembers() {
        setLoading(true);
        try {
            setMembers(await loadMembers());
        } catch (err) {
            console.error("[admin/members] load:", err);
            toast(`회원 목록을 불러오지 못했습니다. 새로고침을 눌러 다시 시도해 주세요. (${err.message})`, "error");
        } finally {
            setLoading(false);
        }
    }

    const handleExport = () => {
        if (sortedMembers.length === 0) {
            toast("내보낼 회원이 없습니다. 검색어나 구분 필터를 확인해 주세요.", "error");
            return;
        }
        const today = kstDateLabel(new Date().toISOString());
        downloadCsv(`북위키_회원목록_${today}`, toCsv(MEMBER_EXPORT_COLUMNS, sortedMembers));
        toast(`${sortedMembers.length.toLocaleString()}명을 엑셀(CSV)로 내려받았습니다.`);
    };

    const handleSort = (key) => {
        let direction = 'asc';
        if (sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const sortedMembers = useMemo(() => {
        let items = [...members];
        
        // Filter
        if (roleFilter !== "all") {
            items = items.filter(m => m.role === roleFilter);
        }
        if (searchTerm) {
            items = items.filter(m => 
                m.nickname.toLowerCase().includes(searchTerm.toLowerCase()) ||
                m.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                m.username.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }

        // Sort
        items.sort((a, b) => {
            const aValue = a[sortConfig.key];
            const bValue = b[sortConfig.key];

            if (aValue === null) return 1;
            if (bValue === null) return -1;

            if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

        return items;
    }, [members, sortConfig, roleFilter, searchTerm]);

    const handleEditNickname = async (member) => {
        if (member.isGuest) {
            toast("비회원 닉네임은 수정할 수 없습니다.", "error");
            return;
        }
        setEditingId(member.id);
        setNewNickname(member.nickname);
    };

    const saveNickname = async (id) => {
        if (!newNickname.trim()) return;

        const { error } = await supabase
            .from("profiles")
            .update({ nickname: newNickname.trim() })
            .eq("id", id);

        if (error) {
            toast(`닉네임을 바꾸지 못했습니다: ${error.message}`, "error");
        } else {
            setEditingId(null);
            fetchMembers();
        }
    };

    return (
        <div className="max-w-7xl mx-auto">
            

            {/* Filters */}
            <div className="flex flex-col md:flex-row gap-4 mb-6">
                <div className="flex-1 relative">
                    <input
                        type="text"
                        placeholder="아이디·이메일·닉네임 검색..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-[#355E3B]"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
                </div>
                <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none"
                >
                    <option value="all">전체 구분</option>
                    <option value="회원">회원</option>
                    <option value="비회원">비회원</option>
                </select>
                <button 
                  onClick={fetchMembers}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg text-sm font-bold transition-colors"
                >
                  새로고침
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={loading}
                  className="px-4 py-2 bg-[#355E3B] hover:bg-[#2b4c30] disabled:opacity-50 text-white rounded-lg text-sm font-bold transition-colors"
                >
                  엑셀 내려받기 ({sortedMembers.length.toLocaleString()}명)
                </button>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                        <thead className="bg-gray-50 text-gray-500 font-bold border-b border-gray-100">
                            <tr>
                                <th onClick={() => handleSort('username')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors">아이디</th>
                                <th onClick={() => handleSort('email')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors">이메일</th>
                                <th onClick={() => handleSort('nickname')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors">닉네임</th>
                                <th onClick={() => handleSort('role')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors">구분</th>
                                <th onClick={() => handleSort('joinDate')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors">가입/첫활동</th>
                                <th onClick={() => handleSort('postCount')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors text-center">게시글</th>
                                <th onClick={() => handleSort('commentCount')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors text-center">댓글</th>
                                <th onClick={() => handleSort('lastVisit')} className="px-6 py-4 cursor-pointer hover:bg-gray-100 transition-colors">최근활동</th>
                                <th className="px-6 py-4 text-right">관리</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr>
                                    <td colSpan="9" className="px-6 py-20 text-center text-gray-400">데이터를 불러오는 중입니다...</td>
                                </tr>
                            ) : sortedMembers.length > 0 ? (
                                sortedMembers.map((m) => (
                                    <tr key={m.id} className="hover:bg-gray-50/50 transition-colors">
                                        <td className="px-6 py-4">
                                            <span className="font-medium text-gray-700">{m.username || "-"}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="text-gray-600">{m.email}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            {editingId === m.id ? (
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="text"
                                                        value={newNickname}
                                                        onChange={(e) => setNewNickname(e.target.value)}
                                                        className="px-2 py-1 border border-[#355E3B] rounded text-xs w-24"
                                                        autoFocus
                                                    />
                                                    <button onClick={() => saveNickname(m.id)} className="text-blue-600 font-bold text-xs">저장</button>
                                                    <button onClick={() => setEditingId(null)} className="text-gray-400 text-xs">취소</button>
                                                </div>
                                            ) : (
                                                <span className="text-gray-600">{m.nickname}</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                                                m.role === '운영자' ? 'bg-red-100 text-red-600' : 
                                                m.role === '회원' ? 'bg-blue-100 text-blue-600' : 
                                                'bg-gray-100 text-gray-600'
                                            }`}>
                                                {m.role}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-gray-500 tabular-nums">
                                            {m.joinDate ? kstDateLabel(m.joinDate) : '-'}
                                        </td>
                                        <td className="px-6 py-4 text-center font-medium text-gray-700">
                                            {m.postCount.toLocaleString()}
                                        </td>
                                        <td className="px-6 py-4 text-center font-medium text-gray-700">
                                            {m.commentCount.toLocaleString()}
                                        </td>
                                        <td className="px-6 py-4 text-gray-500 tabular-nums">
                                            {m.lastVisit ? kstDateTimeLabel(m.lastVisit) : '-'}
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            {!m.isGuest && (
                                                <button 
                                                    onClick={() => handleEditNickname(m)}
                                                    className="text-[#355E3B] hover:underline font-bold text-xs"
                                                >
                                                    닉네임 수정
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="9" className="px-6 py-20 text-center text-gray-400">내역이 없습니다.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
