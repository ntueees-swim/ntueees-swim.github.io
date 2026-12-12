/**
 * Pure utility functions for `duty.html` (2-month `5_Calendar_v2` Duty Schedule & 1-to-1 Swap UI).
 * Compatible with both browser `<script src="js/duty-utils.js">` and Node/Vitest CommonJS `require()`.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var exported = factory();
    for (var key in exported) {
      if (Object.prototype.hasOwnProperty.call(exported, key)) {
        root[key] = exported[key];
      }
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DUTY_WINDOW_DAYS = 63;

  function escapeDutyHtml(raw) {
    return String(raw == null ? '' : raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatLocalYMD(now) {
    var d = now instanceof Date ? now : new Date();
    var yy = d.getFullYear();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return yy + '-' + mm + '-' + dd;
  }

  function formatSlashYMD(dateYMD) {
    if (!dateYMD) return '';
    return String(dateYMD).replace(/-/g, '/');
  }

  function getDutyRowAssignedCount(row) {
    if (!row || row.status !== 'training') return 0;
    var count = 0;
    if (String(row.duty1 || '').trim()) count++;
    if (String(row.duty2 || '').trim()) count++;
    return count;
  }

  function computeDutyScheduleSummary(rows, todayYMD) {
    var list = Array.isArray(rows) ? rows : [];
    var anchor = todayYMD || '';
    var upcomingTrainingCount = 0;
    var fullyAssignedCount = 0;
    var missingSlotCount = 0;
    var offDayCount = 0;

    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r || !r.date) continue;
      if (anchor && r.date < anchor) continue;

      if (r.status === 'training') {
        upcomingTrainingCount++;
        var assigned = getDutyRowAssignedCount(r);
        if (assigned >= 2) {
          fullyAssignedCount++;
        } else {
          missingSlotCount++;
        }
      } else if (r.status === 'off') {
        offDayCount++;
      }
    }

    return {
      totalRows: list.length,
      upcomingTrainingCount: upcomingTrainingCount,
      fullyAssignedCount: fullyAssignedCount,
      missingSlotCount: missingSlotCount,
      offDayCount: offDayCount
    };
  }

  function extractUniqueDutyFamilies(rows, todayYMD) {
    var list = Array.isArray(rows) ? rows : [];
    var anchor = todayYMD || '';
    var counts = Object.create(null);

    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r || r.status !== 'training') continue;
      if (anchor && r.date < anchor) continue;
      var p1 = String(r.duty1 || '').trim();
      var p2 = String(r.duty2 || '').trim();
      if (p1) counts[p1] = (counts[p1] || 0) + 1;
      if (p2 && p2 !== p1) counts[p2] = (counts[p2] || 0) + 1;
    }

    return Object.keys(counts)
      .sort(function (a, b) {
        return a.localeCompare(b, 'zh-Hant');
      })
      .map(function (name) {
        return { name: name, count: counts[name] };
      });
  }

  function filterDutyScheduleRows(rows, options) {
    var list = Array.isArray(rows) ? rows : [];
    var opts = options || {};
    var mode = opts.mode || 'training_and_off';
    var family = String(opts.family || '').trim();
    var todayYMD = opts.todayYMD || '';
    var includePastInWeek = Boolean(opts.includePastInWeek);

    return list.filter(function (r) {
      if (!r || !r.date) return false;
      if (!includePastInWeek && todayYMD && r.date < todayYMD) {
        return false;
      }

      if (family) {
        var d1 = String(r.duty1 || '').trim();
        var d2 = String(r.duty2 || '').trim();
        if (d1 !== family && d2 !== family) return false;
      }

      if (mode === 'training_only') {
        return r.status === 'training';
      }
      if (mode === 'missing_only') {
        return r.status === 'training' && getDutyRowAssignedCount(r) < 2;
      }
      if (mode === 'all_days') {
        return true;
      }
      return r.status === 'training' || r.status === 'off';
    });
  }

  function groupDutyRowsByMonth(rows) {
    var list = Array.isArray(rows) ? rows : [];
    var groups = [];
    var map = Object.create(null);

    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var ym = String(r.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      if (!map[ym]) {
        var parts = ym.split('-');
        var group = {
          yearMonth: ym,
          label: parts[0] + ' 年 ' + parts[1] + ' 月',
          rows: []
        };
        map[ym] = group;
        groups.push(group);
      }
      map[ym].rows.push(r);
    }

    return groups;
  }

  /**
   * Renders each duty parent slot as a unified Split Pill (`[ @稱謂 | ⇄ ]`, Option A)
   * stacked vertically on the right side of each duty day cell/card.
   */
  function buildDutyParentPillsHtml(row, selectedFamily, swapUiState) {
    var state = swapUiState || {};
    var todayYMD = state.todayYMD || '';
    var myFamilyName = String(state.myFamilyName || '').trim();
    var pendingSlots = state.pendingSwapSlots || [];
    var pendingSet = Object.create(null);
    for (var s = 0; s < pendingSlots.length; s++) {
      pendingSet[pendingSlots[s]] = true;
    }

    var p1 = String(row.duty1 || '').trim();
    var p2 = String(row.duty2 || '').trim();
    var list = [];
    if (p1) list.push(p1);
    if (p2) list.push(p2);

    var isPast = Boolean(todayYMD && row.date && row.date < todayYMD);
    var isToday = Boolean(todayYMD && row.date && row.date === todayYMD);
    var html = '<div class="swim-duty-slot-grid">';

    for (var i = 0; i < list.length; i++) {
      var name = list[i];
      var isSelected = selectedFamily && selectedFamily === name;
      var isMine = Boolean(myFamilyName && myFamilyName === name);
      var isPending = Boolean(pendingSet[row.date + '|' + name]);

      var pillCls =
        'swim-duty-split-pill' +
        (isSelected ? ' is-selected' : '') +
        (isMine ? ' is-mine' : '') +
        (isPending ? ' is-pending' : '');

      var famCls =
        'swim-duty-family-btn' +
        (isSelected ? ' is-selected' : '') +
        (isMine ? ' is-mine' : '');

      var rightActionHtml = '';
      if (!isPast) {
        if (isPending) {
          rightActionHtml =
            '<span class="swim-duty-split-tag is-pending" title="異動申請審核中">審核</span>';
        } else if (isMine) {
          rightActionHtml =
            '<span class="swim-duty-split-tag is-mine" title="您的值班場次">我的</span>';
        } else if (isToday) {
          rightActionHtml =
            '<button type="button" class="swim-duty-swap-btn is-cover"' +
            ' data-swap-mode="cover"' +
            ' data-swap-date="' +
            escapeDutyHtml(row.date) +
            '" data-swap-family="' +
            escapeDutyHtml(name) +
            '" title="頂替 @' +
            escapeDutyHtml(name) +
            ' 今日早訓值班"' +
            ' aria-label="申請頂替 @' +
            escapeDutyHtml(name) +
            ' 今日 ' +
            escapeDutyHtml(row.shortDate || row.date) +
            ' 值班">頂替</button>';
        } else {
          rightActionHtml =
            '<button type="button" class="swim-duty-swap-btn"' +
            ' data-swap-mode="swap"' +
            ' data-swap-date="' +
            escapeDutyHtml(row.date) +
            '" data-swap-family="' +
            escapeDutyHtml(name) +
            '" title="與 @' +
            escapeDutyHtml(name) +
            ' 交換值班"' +
            ' aria-label="申請與 @' +
            escapeDutyHtml(name) +
            ' 交換 ' +
            escapeDutyHtml(row.shortDate || row.date) +
            ' 值班">⇄</button>';
        }
      }

      html +=
        '<div class="' +
        pillCls +
        '">' +
        '<button type="button" class="' +
        famCls +
        '" data-family="' +
        escapeDutyHtml(name) +
        '" aria-pressed="' +
        String(Boolean(isSelected)) +
        '" title="點擊篩選 @' +
        escapeDutyHtml(name) +
        ' 的值班場次">@' +
        escapeDutyHtml(name) +
        '</button>' +
        rightActionHtml +
        '</div>';
    }

    var missing = 2 - list.length;
    if (missing > 0) {
      var spanCls = list.length === 0 ? ' is-full-span' : '';
      html +=
        '<div class="swim-duty-split-pill is-missing' +
        spanCls +
        '">' +
        '<span class="swim-duty-split-missing-lbl">📌 待排 ' +
        missing +
        ' 人</span>' +
        '</div>';
    }

    html += '</div>';
    return html;
  }

  function buildDutyMonthSectionHtml(group, todayYMD, selectedFamily, swapUiState) {
    if (!group || !Array.isArray(group.rows) || group.rows.length === 0) return '';
    var captionId = 'duty-month-' + escapeDutyHtml(group.yearMonth);
    var trainingInMonth = 0;
    for (var c = 0; c < group.rows.length; c++) {
      if (group.rows[c].status === 'training') trainingInMonth++;
    }

    var mergedSwapState = Object.assign({ todayYMD: todayYMD }, swapUiState || {});

    var rowsHtml = '';
    for (var i = 0; i < group.rows.length; i++) {
      var r = group.rows[i];
      var isToday = todayYMD && r.date === todayYMD;
      var isPast = todayYMD && r.date < todayYMD;
      var isWeekend = r.weekday === '六' || r.weekday === '日';
      var trClasses = ['swim-duty-tr', 'is-' + escapeDutyHtml(r.status || 'rest')];
      if (isToday) trClasses.push('is-today');
      if (isPast) trClasses.push('is-past');
      if (isWeekend) trClasses.push('is-weekend');

      var todayBadge = isToday
        ? '<span class="swim-duty-today-tag">今日</span>'
        : '';

      var dateCellHtml =
        '<div class="swim-duty-date-main">' +
        '<span class="swim-duty-md">' +
        escapeDutyHtml(r.shortDate || r.date.slice(5).replace('-', '/')) +
        '</span>' +
        '<span class="swim-duty-wk">(' +
        escapeDutyHtml(r.weekday || '') +
        ')</span>' +
        todayBadge +
        '</div>';

      var timeCellHtml = '';
      var locCellHtml = '';
      var peopleCellHtml = '';

      if (r.status === 'training') {
        var timeRange = r.endTime ? r.startTime + ' – ' + r.endTime : r.startTime;
        timeCellHtml = '<span class="swim-duty-time">' + escapeDutyHtml(timeRange) + '</span>';

        locCellHtml =
          '<div class="swim-duty-loc-wrap">' +
          '<span class="swim-duty-loc">' +
          escapeDutyHtml(r.location || '泳池') +
          '</span>' +
          (r.note
            ? '<span class="swim-duty-note">' + escapeDutyHtml(r.note) + '</span>'
            : '') +
          '</div>';

        peopleCellHtml = buildDutyParentPillsHtml(r, selectedFamily, mergedSwapState);
      } else if (r.status === 'off') {
        timeCellHtml = '<span class="swim-duty-off-badge">⏸️ 停訓</span>';
        locCellHtml =
          '<span class="swim-duty-off-note">' +
          escapeDutyHtml(r.note || '本日停訓（無須值班）') +
          '</span>';
        peopleCellHtml = '<span class="swim-duty-rest-dash">免值班</span>';
      } else {
        timeCellHtml = '<span class="swim-duty-rest-dash">休息日</span>';
        locCellHtml = '<span class="swim-duty-rest-dash">—</span>';
        peopleCellHtml = '<span class="swim-duty-rest-dash">—</span>';
      }

      rowsHtml +=
        '<tr class="' +
        trClasses.join(' ') +
        '" data-date="' +
        escapeDutyHtml(r.date) +
        '">' +
        '<th scope="row" class="swim-duty-th-row">' +
        dateCellHtml +
        '</th>' +
        '<td class="swim-duty-td td-time">' +
        timeCellHtml +
        '</td>' +
        '<td class="swim-duty-td td-loc">' +
        locCellHtml +
        '</td>' +
        '<td class="swim-duty-td td-people">' +
        peopleCellHtml +
        '</td>' +
        '</tr>';
    }

    return (
      '<section class="swim-duty-month-sec" aria-labelledby="' +
      captionId +
      '">' +
      '<div class="swim-grade-row swim-duty-month-hdr">' +
      '<div class="swim-grade-dot"></div>' +
      '<h2 id="' +
      captionId +
      '" class="swim-grade-name" style="margin:0;">' +
      escapeDutyHtml(group.label) +
      '</h2>' +
      '<span class="swim-grade-cnt">(' +
      trainingInMonth +
      ' 場訓練)</span>' +
      '</div>' +
      '<div tabindex="0" role="region" aria-labelledby="' +
      captionId +
      '" class="swim-duty-table-wrap">' +
      '<table class="swim-duty-table">' +
      '<thead>' +
      '<tr>' +
      '<th scope="col">值班日期</th>' +
      '<th scope="col">訓練時間</th>' +
      '<th scope="col">訓練地點 / 備註</th>' +
      '<th scope="col">值班人員 · 篩選 / 交換</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>'
    );
  }

  return {
    DUTY_WINDOW_DAYS: DUTY_WINDOW_DAYS,
    escapeDutyHtml: escapeDutyHtml,
    formatLocalYMD: formatLocalYMD,
    formatSlashYMD: formatSlashYMD,
    getDutyRowAssignedCount: getDutyRowAssignedCount,
    computeDutyScheduleSummary: computeDutyScheduleSummary,
    extractUniqueDutyFamilies: extractUniqueDutyFamilies,
    filterDutyScheduleRows: filterDutyScheduleRows,
    groupDutyRowsByMonth: groupDutyRowsByMonth,
    buildDutyParentPillsHtml: buildDutyParentPillsHtml,
    buildDutyMonthSectionHtml: buildDutyMonthSectionHtml
  };
});
