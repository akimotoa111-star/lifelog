import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiaryText } from '../js/diary-import.js';

const exportedDiary = [
  '10年日記',
  '日記:3 写真:0 タグ:0',
  '2024/01/01 ~ 2024/03/01',
  '2024/1/1 月曜日 09:30 元日 ',
  '一件目',
  '',
  '2024/2/29',
  '  本文の続き',
  '',
  '2024/1/1 月曜日 12:00 元日 ',
  '同じ日の二件目',
  '2024/2/29 木曜日 ',
  '時刻のない記録',
  '',
].join('\n');

test('preserves the exported date, time, holiday and body for each entry', () => {
  assert.deepEqual(parseDiaryText(exportedDiary), [
    { date: '2024-01-01', time: '09:30', holiday: '元日', content: '一件目\n\n2024/2/29\n  本文の続き\n' },
    { date: '2024-01-01', time: '12:00', holiday: '元日', content: '同じ日の二件目' },
    { date: '2024-02-29', content: '時刻のない記録' },
  ]);
});

test('rejects an export whose entry count does not match its summary', () => {
  assert.throws(() => parseDiaryText(exportedDiary.replace('日記:3', '日記:4')), /4件.*3件/);
});

test('rejects an export with an inconsistent weekday', () => {
  assert.throws(() => parseDiaryText(exportedDiary.replace('2024/1/1 月曜日', '2024/1/1 火曜日')), /4行目.*曜日/);
});

test('continues to read text with plain date headings', () => {
  assert.deepEqual(parseDiaryText('２０２４年２月２９日（木）\r\n本文\r\n2024-03-01\r\n次の本文\r\n'), [
    { date: '2024-02-29', content: '本文' },
    { date: '2024-03-01', content: '次の本文' },
  ]);
});
