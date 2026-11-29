/* Parses the timetable PDF exported by the school system, entirely on the device. */
(function (root, factory) {
  const value = factory();
  if (typeof module === 'object' && module.exports) module.exports = value;
  else root.LightPdfImport = value;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const DAY_RANGES = [
    [99, 203], [203, 307], [307, 411], [411, 515], [515, 619], [619, 723], [723, 827],
  ];
  const compact = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  async function defaultInflate(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw Error('当前浏览器不支持 PDF 解压，请更新系统或浏览器后重试');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function latin1(bytes) {
    let out = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return out;
  }

  function unescapeBytes(value) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const c = value.charCodeAt(i);
      if (c !== 92) { out.push(c & 0xff); continue; }
      const n = value.charCodeAt(++i);
      const map = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12, 40: 40, 41: 41, 92: 92 };
      if (map[n] !== undefined) { out.push(map[n]); continue; }
      if (n >= 48 && n <= 55) {
        let oct = String.fromCharCode(n);
        for (let k = 0; k < 2; k++) {
          const next = value.charCodeAt(i + 1);
          if (next >= 48 && next <= 55) { oct += String.fromCharCode(next); i++; }
        }
        out.push(parseInt(oct, 8) & 0xff);
        continue;
      }
      out.push(n & 0xff);
    }
    return new Uint8Array(out);
  }

  function decodePdfText(bytes) {
    let text = '';
    try {
      text = new TextDecoder('utf-16be').decode(bytes);
    } catch (_) {
      text = latin1(bytes);
    }
    // The school PDF uses UniGB-UCS2-H. If that did not produce CJK/ASCII, try GBK.
    const bad = (text.match(/\uFFFD/g) || []).length;
    if (!text || bad > 2 || /[\u0000-\u0008\u000e-\u001f]/.test(text)) {
      try {
        const gbk = new TextDecoder('gbk').decode(bytes);
        if (gbk && !/\uFFFD/.test(gbk)) text = gbk;
      } catch (_) {}
    }
    return text.replace(/\u0000/g, '');
  }

  function parseContent(content, page, runs) {
    const re = /([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+Tm|\((?:\\.|[^\\)])*\)\s*Tj/g;
    let x = 0, y = 0;
    for (const m of content.matchAll(re)) {
      if (m[1] !== undefined) {
        x = +m[5];
        y = +m[6];
        continue;
      }
      const raw = m[0];
      const inner = raw.slice(1, raw.lastIndexOf(')'));
      const text = decodePdfText(unescapeBytes(inner));
      if (text.trim()) runs.push({ page, x, y, text });
    }
  }

  function dayForX(x) {
    for (let i = 0; i < DAY_RANGES.length; i++) {
      if (x >= DAY_RANGES[i][0] && x < DAY_RANGES[i][1]) return i + 1;
    }
    return 0;
  }

  function isMeta(text) {
    return /^[（(]/.test(text) || /^\//.test(text) || /^[:：]/.test(text) ||
      /教师\s*[:：]/.test(text) || /场地\s*[:：]/.test(text) || /校区\s*[:：]/.test(text) ||
      /教学班组成/.test(text) || /课程性质/.test(text) || /简称\s*[:：]/.test(text) ||
      /周/.test(text) || /节/.test(text) ||
      /^(必|选|公必|专必|公选|专选)$/.test(text) ||
      /^\d{4}.*班/.test(text) || /^[0-9]+人/.test(text) || /^\)/.test(text);
  }

  function normalizeWeeks(raw) {
    let s = compact(raw)
      .replace(/（/g, '(').replace(/）/g, ')')
      .replace(/[~～—－至]/g, '-')
      .replace(/[，、；;]/g, ',')
      .replace(/第/g, '')
      .replace(/周/g, '')
      .replace(/\s+/g, '')
      .replace(/\(单双\)/g, '');
    s = s.replace(/^[^\d]*/, '');
    return s.replace(/^,|,$/g, '');
  }

  function parseRuns(runs) {
    let termLabel = '';
    for (const run of runs) {
      const m = run.text.match(/(\d{4}-\d{4})\s*学年第\s*(\d+)\s*学期/);
      if (m) { termLabel = m[1] + ' 学年 · 第 ' + m[2] + ' 学期'; break; }
    }
    // Keep only runs inside a day column and below the page header.
    const byDay = Array.from({ length: 8 }, () => []);
    for (const run of runs) {
      if (!run.text.trim()) continue;
      if (/打印时间/.test(run.text)) continue;
      if (run.page === 1 && run.y >= 515) continue;
      const day = dayForX(run.x);
      if (!day) continue;
      byDay[day].push(run);
    }

    const courses = [];
    const warnings = [];

    for (let day = 1; day <= 7; day++) {
      const list = byDay[day].slice().sort((a, b) => (a.page - b.page) || (b.y - a.y) || (a.x - b.x));
      // Merge runs on the same visual line.
      const lines = [];
      for (const run of list) {
        const last = lines[lines.length - 1];
        if (last && last.page === run.page && Math.abs(last.y - run.y) <= 1.5) {
          last.text += run.text;
        } else {
          lines.push({ page: run.page, y: run.y, text: run.text });
        }
      }
      const clean = lines.map(l => ({ ...l, text: compact(l.text) })).filter(l => l.text);

      const schedule = [];
      for (let i = 0; i < clean.length; i++) {
        if (/^\(\d+-\d+节\)/.test(clean[i].text)) schedule.push(i);
      }
      for (let k = 0; k < schedule.length; k++) {
        const si = schedule[k];
        const next = k + 1 < schedule.length ? schedule[k + 1] : clean.length;
        const line = clean[si].text;
        const m = line.match(/^\((\d+)-(\d+)节\)(.+)$/);
        if (!m) continue;
        const rawWeeks = m[3].split('/')[0];
        const weeks = normalizeWeeks(rawWeeks);
        if (!weeks) { warnings.push('第 ' + day + ' 天有一门课没读到周次'); continue; }

        // Name: the one or two non-metadata lines directly above the schedule line.
        const nameLines = [];
        for (let j = si - 1; j >= 0 && nameLines.length < 2; j--) {
          if (isMeta(clean[j].text)) break;
          nameLines.unshift(clean[j].text);
        }
        if (!nameLines.length) {
          warnings.push('第 ' + day + ' 天有一门课没读到名称，已跳过');
          continue;
        }

        // Metadata ends where the next course name begins.
        let metaEnd = next;
        if (k + 1 < schedule.length) {
          let count = 0;
          for (let j = next - 1; j > si && count < 2; j--) {
            if (isMeta(clean[j].text)) break;
            metaEnd = j;
            count++;
          }
        }
        const meta = clean.slice(si, metaEnd).map(l => l.text).join('');
        const location = ((meta.match(/\/场地:(.*?)(?:\/教师:|$)/) || [])[1] || '').replace(/^[:：]/, '');
        const teacher = ((meta.match(/\/教师:(.*?)(?:\/教学班|$)/) || [])[1] || '').replace(/^[:：]/, '');
        courses.push({
          name: compact(nameLines.join('')),
          day,
          weeks,
          start: +m[1],
          end: +m[2],
          location: compact(location).replace(/\(\d+人\)/g, ''),
          teacher: compact(teacher),
        });
      }
    }

    if (!courses.length) return { error: 'PDF 里没有读到课程。请确认导出的是教务系统的学期课表 PDF。' };
    return { courses, warnings: [...new Set(warnings)], termLabel, sourceKind: 'PDF 课表' };
  }

  async function extractRuns(buffer, deps) {
    const inflate = deps && deps.inflate ? deps.inflate : defaultInflate;
    const bytes = new Uint8Array(buffer);
    const text = latin1(bytes);
    const runs = [];
    let page = 0;
    for (const m of text.matchAll(/stream\r?\n/g)) {
      const start = m.index + m[0].length;
      const end = text.indexOf('endstream', start);
      if (end < 0) continue;
      let raw = text.slice(start, end).replace(/\r?\n$/, '');
      const rawBytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) rawBytes[i] = raw.charCodeAt(i) & 0xff;
      let dec;
      try { dec = await inflate(rawBytes); } catch (_) { continue; }
      const content = latin1(dec);
      if (!content.includes('Tj')) continue;
      page++;
      parseContent(content, page, runs);
    }
    return runs;
  }

  async function parse(buffer, deps) {
    const bytes = new Uint8Array(buffer);
    if(latin1(bytes.subarray(0,5))!=='%PDF-')return {error:'所选文件不是有效的 PDF，请重新选择教务系统导出的课表。'};
    if(!(deps && deps.inflate) && typeof DecompressionStream === 'undefined')return {error:'当前浏览器不支持 PDF 解压，请更新系统或浏览器后重试。'};
    const runs = await extractRuns(buffer, deps);
    if (!runs.length) return { error: '没有读取到支持的 PDF 文字内容。请使用教务系统直接导出的文字版课表 PDF，截图、扫描件或其他排版可能无法识别。' };
    return parseRuns(runs);
  }

  return { parse, __extractRuns: extractRuns, __parseRuns: parseRuns };
});
