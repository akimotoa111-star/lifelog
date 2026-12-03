const exportHeadingPattern = /^(\d{4})\/(\d{1,2})\/(\d{1,2})[ \t]+([月火水木金土日])曜日(?:[ \t]+(\d{2}:\d{2}))?(?:[ \t]+(.+))?$/u;
const plainHeadingPattern = /^(\d{4})(?:年(\d{1,2})月(\d{1,2})日|(\/|-|\.)(\d{1,2})\4(\d{1,2}))(?:\s*(?:\([月火水木金土日](?:曜(?:日)?)?\)|[月火水木金土日]曜日))?$/u;

function decodeDiaryText(buffer) {
  const bytes = new Uint8Array(buffer);
  const [first, second, third] = bytes;
  if (first === 0xff && second === 0xfe) {
    return new TextDecoder('utf-16le', { fatal: true }).decode(bytes);
  }
  if (first === 0xfe && second === 0xff) {
    return new TextDecoder('utf-16be', { fatal: true }).decode(bytes);
  }
  if (first === 0xef && second === 0xbb && third === 0xbf) {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift_jis', { fatal: true }).decode(bytes);
  }
}

function getExportCount(lines) {
  if (lines[0]?.trim() !== '10年日記') return null;
  const summary = /^日記:\s*(\d+)\s+写真:\s*\d+\s+タグ:\s*\d+$/u.exec(lines[1]?.trim());
  const rangePattern = /^\d{4}\/\d{1,2}\/\d{1,2}\s*~\s*\d{4}\/\d{1,2}\/\d{1,2}$/u;
  if (!summary || !rangePattern.test(lines[2]?.trim())) {
    throw new Error('10年日記のファイル先頭の件数または期間を読み取れませんでした。');
  }
  return Number(summary[1]);
}

function parseDate(year, month, day, lineNumber) {
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (year === '0000' || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(date)) {
    throw new Error(`${lineNumber}行目の日付が正しくありません。`);
  }
  return { date, weekday: '日月火水木金土'[parsed.getUTCDay()] };
}

function parseExportHeading(line, lineNumber) {
  const match = exportHeadingPattern.exec(line.trim());
  if (!match) return null;
  const [, year, month, day, weekdayLabel, time, holiday] = match;
  const { date, weekday } = parseDate(year, month, day, lineNumber);
  if (weekdayLabel !== weekday) throw new Error(`${lineNumber}行目の日付と曜日が一致しません。`);
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(time)) {
    throw new Error(`${lineNumber}行目の時刻が正しくありません。`);
  }
  return { date, ...(time && { time }), ...(holiday && { holiday }) };
}

function parsePlainHeading(line, lineNumber) {
  const heading = line.trim().replace(/^[【\[](.+)[】\]]$/u, '$1').normalize('NFKC');
  const match = plainHeadingPattern.exec(heading);
  if (!match) return null;
  const [, year, japaneseMonth, japaneseDay, , numericMonth, numericDay] = match;
  const { date } = parseDate(year, japaneseMonth || numericMonth, japaneseDay || numericDay, lineNumber);
  return { date };
}

export function parseDiaryText(text) {
  const lines = text.replace(/^\uFEFF/u, '').split(/\r\n?|\n/);
  if (lines.at(-1) === '') lines.pop();
  const expectedCount = getExportCount(lines);
  const isExport = expectedCount !== null;
  const parseHeading = isExport ? parseExportHeading : parsePlainHeading;
  const entries = [];
  let heading;
  let bodyStart;
  let headingCount = 0;
  const appendEntry = end => {
    if (!heading) return;
    const body = lines.slice(bodyStart, end).join('\n');
    const content = isExport ? body : body.replace(/^(?:[^\S\n]*\n)+|(?:\n[^\S\n]*)+$/g, '');
    if (content.trim()) entries.push({ ...heading, content });
  };

  for (let index = isExport ? 3 : 0; index < lines.length; index += 1) {
    const line = lines[index];
    const nextHeading = parseHeading(line, index + 1);
    if (!nextHeading) {
      if (!heading && line.trim()) throw new Error(`${index + 1}行目に日付の見出しがありません。`);
      continue;
    }
    appendEntry(index);
    heading = nextHeading;
    bodyStart = index + 1;
    headingCount += 1;
  }

  appendEntry(lines.length);
  if (isExport && headingCount !== expectedCount) {
    throw new Error(`ファイルに記載された${expectedCount}件のうち、日付の見出しを${headingCount}件読み取れました。ファイルを確認してください。`);
  }
  if (!entries.length) throw new Error('本文のある日記が見つかりませんでした。');
  return entries;
}

export async function readDiaryFile(file) {
  let text;
  try {
    text = decodeDiaryText(await file.arrayBuffer());
  } catch {
    throw new Error('ファイルを読み込めませんでした。テキストファイルを確認してください。');
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(text)) {
    throw new Error('テキストファイルを選択してください。');
  }
  return parseDiaryText(text);
}
