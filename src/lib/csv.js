/**
 * 엑셀에서 바로 여는 CSV 내려받기 (관리자 화면 전용).
 *
 * - 맨 앞에 BOM 을 붙여야 엑셀이 한글을 깨뜨리지 않는다.
 * - =, +, -, @ 로 시작하는 칸은 엑셀이 수식으로 실행한다(댓글은 누구나 쓴다).
 *   그런 칸은 앞에 ' 를 붙여 글자로 둔다. 단 「-12」 같은 숫자는 그대로 둔다.
 */

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

function cell(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * @param {Array<{ label: string, value: (row: object, index: number) => unknown }>} columns
 * @param {object[]} rows
 */
export function toCsv(columns, rows) {
  const header = columns.map((c) => cell(c.label)).join(",");
  const body = rows.map((row, i) => columns.map((c) => cell(c.value(row, i))).join(","));
  return "﻿" + [header, ...body].join("\r\n");
}

/** 파일 이름에 쓸 수 없는 글자를 걷어 낸다. */
export function safeFileName(name) {
  return String(name || "내보내기")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function downloadCsv(fileName, csvText) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeFileName(fileName)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
