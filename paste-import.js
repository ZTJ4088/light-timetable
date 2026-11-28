/* Parses a timetable page copied from Safari, so no Shortcut is required. */
(function (root, factory) {
  const value = factory();
  if (typeof module === 'object' && module.exports) module.exports = value;
  else root.LightPasteImport = value;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const compact = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  function textOf(el) {
    return el ? compact(el.textContent) : '';
  }

  function selectedText(doc, id) {
    const el = doc.querySelector('#' + id);
    if (!el) return '';
    if (el.tagName === 'SELECT') {
      const option = el.options && el.options[el.selectedIndex];
      return compact(option ? option.textContent : el.value);
    }
    return compact(el.value || el.textContent);
  }

  function stripName(value) {
    return compact(value)
      .replace(/[☆★]/g, '')
      .replace(/【调】/g, '')
      .replace(/^课程\s*[:：]?\s*/, '');
  }

  function parentOf(el) {
    return el.closest('p') || el.parentElement || el;
  }

  function fieldByTitle(block, title, preferSelf) {
    let el = null;
    try {
      el = block.querySelector('[title="' + title + '"]');
    } catch (_) {}
    if (!el) return '';
    const own = textOf(el);
    const holder = parentOf(el);
    // "节/周" and "周次" usually contain the value themselves; "教师" often has the value in a sibling.
    let value = preferSelf && own ? own : textOf(holder);
    if (!value) value = own;
    const label = compact(el.textContent);
    if (label && value.startsWith(label) && value.length > label.length && /[:：]$/.test(label)) {
      value = value.slice(label.length).trim();
    }
    value = value.replace(new RegExp('^(?:' + title + ')\\s*[:：]?\\s*'), '');
    return compact(value);
  }

  function ownTitleField(block, labels) {
    const raw = block.getAttribute && block.getAttribute('title');
    if (!raw) return '';
    for (const label of labels) {
      const m = String(raw).match(new RegExp(label + '\\s*[:：]\\s*([^\\n;；]+)'));
      if (m) return compact(m[1]);
    }
    return '';
  }

  function normalizeWeeks(raw) {
    let s = compact(raw)
      .replace(/（/g, '(').replace(/）/g, ')')
      .replace(/[~～—－至]/g, '-')
      .replace(/[，、；;]/g, ',')
      .replace(/第/g, '')
      .replace(/周/g, '')
      .replace(/\s+/g, '');
    // Drop a leading section range such as "(1-2节)".
    s = s.replace(/^\(?\d+(?:-\d+)?节\)?/, '');
    s = s.replace(/^[^\d]*/, '');
    s = s.replace(/\(单双\)/g, '');
    return s.replace(/^,|,$/g, '');
  }

  function parseSections(raw, fallbackStart, fallbackSpan) {
    const s = compact(raw);
    let m = s.match(/[（(]?\s*(?:第)?\s*(\d{1,2})\s*[-~～至]\s*(\d{1,2})\s*节/);
    if (m) return { start: +m[1], end: +m[2] };
    m = s.match(/[（(]?\s*(?:第)?\s*(\d{1,2})\s*节/);
    if (m) return { start: +m[1], end: +m[1] };
    if (fallbackStart) return { start: fallbackStart, end: fallbackStart + (fallbackSpan || 1) - 1 };
    return null;
  }

  function weeksFromText(text) {
    const m = compact(text).match(
      /(?:第)?\s*(\d{1,2}(?:\s*[-~～至]\s*\d{1,2})?(?:\s*[,，、]\s*\d{1,2}(?:\s*[-~～至]\s*\d{1,2})?)*)\s*周/
    );
    return m ? normalizeWeeks(m[0]) : '';
  }

  function courseName(block, td) {
    let name = compact(block.getAttribute && block.getAttribute('data-course-name'));
    if (!name) name = stripName(textOf(block.querySelector('[title="课程"] font, [title="课程名称"] font')));
    if (!name) name = stripName(textOf(block.querySelector('.title, .course-title, .kcmc, u')));
    if (!name) {
      const spanText = stripName(textOf(block.querySelector('span font')));
      // Do not mistake the "(1-2节)1-16周" label for the course name.
      if (spanText && !/^\s*[（(]?\d+\s*[-~～]/.test(spanText) && !/^\s*\d[\d,，、\-~～\s]*周/.test(spanText)) name = spanText;
    }
    if (!name) {
      name = stripName(ownTitleField(block, ['课程', '课程名称']));
    }
    if (!name) {
      const first = block.querySelector('p, div');
      if (first && first !== block) name = stripName(textOf(first).split(/[（(]/)[0]);
    }
    if (!name) name = stripName(textOf(block).split(/\s{2,}/)[0]).slice(0, 80);
    return name;
  }

  function parseBlock(block, td, day, section, span) {
    const combined = ownTitleField(block, ['节/周']) || '';
    const sectionWeekText = fieldByTitle(block, '节/周', true) || combined;
    let weeks = normalizeWeeks(fieldByTitle(block, '周次', true) || ownTitleField(block, ['周次', '周数']));
    if (!weeks && sectionWeekText) weeks = normalizeWeeks(sectionWeekText);
    if (!weeks) weeks = weeksFromText(textOf(block));

    let sectionText = sectionWeekText || fieldByTitle(block, '节次', true) || ownTitleField(block, ['节次', '节']);
    if (!sectionText) {
      const m = textOf(block).match(/[（(]?\s*(?:第)?\s*\d{1,2}\s*[-~～至]\s*\d{1,2}\s*节/);
      if (m) sectionText = m[0];
    }
    const sections = parseSections(sectionText, section, span);

    const teacher =
      fieldByTitle(block, '教师') || ownTitleField(block, ['教师', '老师']) || textOf(block.querySelector('.teacher, .jsxm'));
    let location =
      fieldByTitle(block, '上课地点') ||
      fieldByTitle(block, '教室') ||
      ownTitleField(block, ['上课地点', '地点', '教室']) ||
      textOf(block.querySelector('.location, .cdmc'));
    if (!location) {
      const lines = [...block.querySelectorAll('p')].map(textOf).filter(Boolean).reverse();
      location = lines.find(line => line.length <= 40 && !/周|节|教师|老师|课程/.test(line)) || '';
    }

    return {
      name: courseName(block, td),
      day,
      weeks,
      start: sections ? sections.start : 0,
      end: sections ? sections.end : 0,
      teacher: compact(teacher),
      location: compact(location),
    };
  }

  function parseDocument(doc) {
    const warnings = [];
    const courses = [];
    const table =
      doc.querySelector('#kbgrid_table_0') ||
      doc.querySelector('#kbgrid_table_1') ||
      doc.querySelector('table.kbgrid_table') ||
      [...doc.querySelectorAll('table')].find(t => t.querySelector('td[id]'));

    const cells = table ? [...table.querySelectorAll('td[id]')] : [...doc.querySelectorAll('td[id]')];
    for (const td of cells) {
      const id = td.getAttribute('id') || '';
      const idMatch = id.match(/^(\d+)[-_](\d+)$/);
      let day = idMatch ? +idMatch[1] : 0;
      let section = idMatch ? +idMatch[2] : 0;
      if (day < 1 || day > 7) day = 0;

      if (!day) {
        const dataDay = td.getAttribute('data-day') || '';
        const m = dataDay.match(/[1-7]/);
        if (m) day = +m[0];
      }
      if (!day) {
        const row = td.parentElement;
        const header = table && table.rows && table.rows[0];
        if (row && header && header.cells.length === 8 && row.cells.length === 8) day = td.cellIndex;
      }
      const span = +(td.getAttribute('rowspan') || 1);

      let blocks = [...td.querySelectorAll('.timetable_con, .kbcontent, .kb-content, [data-course-name]')];
      blocks = blocks.filter(b => !blocks.some(other => other !== b && b.contains(other)));
      if (!blocks.length) {
        blocks = [...td.querySelectorAll('div')].filter(
          b => compact(b.textContent) && ![...b.querySelectorAll('div')].some(child => compact(child.textContent))
        );
      }
      if (!blocks.length && compact(td.textContent)) blocks = [td];

      for (const block of blocks) {
        const course = parseBlock(block, td, day, section, span);
        if (!course.name) {
          warnings.push('有一门课程没有读到名称，已跳过');
          continue;
        }
        if (!course.day) {
          warnings.push(course.name + '：无法确定星期，已跳过');
          continue;
        }
        if (!course.weeks) {
          warnings.push(course.name + '：无法确定周次，已跳过');
          continue;
        }
        if (!course.start || !course.end) {
          warnings.push(course.name + '：无法确定节次，已跳过');
          continue;
        }
        courses.push(course);
      }
    }

    if (!courses.length) {
      return {
        error: table
          ? '找到了课表表格，但没有读到课程。请确认课表已经查询出来，再全选复制。'
          : '没有找到课表表格。请确认复制的是“学期课表”页面，而不是登录页。',
      };
    }

    const year = selectedText(doc, 'xnm');
    const term = selectedText(doc, 'xqm');
    return {
      courses,
      termLabel: year ? year + ' 学年 · 第 ' + (term || '?') + ' 学期' : '',
      warnings: [...new Set(warnings)],
      sourceKind: '粘贴的课表页面',
    };
  }

  function parse(html, docOverride) {
    if (!html || !String(html).trim()) throw Error('粘贴内容是空的');
    const doc = docOverride || new DOMParser().parseFromString(String(html), 'text/html');
    return parseDocument(doc);
  }

  return { parse };
});
