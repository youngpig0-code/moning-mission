const TT_DAYS = ["월", "화", "수", "목", "금"];
const TT_SLOTS = [
  "8:00", "8:30", "9:00", "9:30", "10:00", "10:30",
  "11:00", "11:30", "12:00", "12:30", "13:00", "13:30",
  "14:00", "14:30", "15:00", "15:30", "16:00", "16:30",
  "17:00", "17:30", "18:00", "18:30", "19:00", "19:30",
  "20:00", "20:30"
];

let ttCurrentKid = "홍리안";
let ttActiveColor = "";
let ttColorModeActive = false;
let ttEditingCell = null;
let ttSelectedBlock = null; // { dayIdx, startIdx, endIdx }
let ttColorTargetBlock = null; // 색상을 적용할 최근 선택/편집 블록
let ttStore = {
  홍리안: createEmptyTimetable("리안이 시간표"),
  홍지운: createEmptyTimetable("지운이 시간표")
};

function initTimetableRangeSelects() {
  const startSel = document.getElementById("ttRangeStart");
  const endSel = document.getElementById("ttRangeEnd");
  if (!startSel || !endSel) return;

  const opts = TT_SLOTS.map((t, idx) => `<option value="${idx}">${t}</option>`).join("");
  startSel.innerHTML = opts;
  endSel.innerHTML = opts;
  startSel.value = "4";  // 10:00
  endSel.value = "12"; // 14:00
}

function createEmptyTimetable(defaultTitle) {
  const cells = {};
  TT_DAYS.forEach((_, dIdx) => {
    TT_SLOTS.forEach((_, sIdx) => {
      cells[`${dIdx}_${sIdx}`] = { text: "", color: "" };
    });
  });
  return { title: defaultTitle, date: TODAY, cells };
}

function normalizeTimetableData(kidName, raw) {
  const base = createEmptyTimetable(kidName === "홍리안" ? "리안이 시간표" : "지운이 시간표");
  if (!raw) return base;
  base.title = raw.title || base.title;
  base.date = raw.date || TODAY;
  const srcCells = raw.cells || {};
  Object.keys(base.cells).forEach(key => {
    if (srcCells[key]) {
      base.cells[key] = {
        text: String(srcCells[key].text || ""),
        color: String(srcCells[key].color || "")
      };
    }
  });
  return base;
}

function switchTimetableKid(kidName) {
  ttCurrentKid = kidName;
  ttEditingCell = null;
  ttSelectedBlock = null;
  ttColorTargetBlock = null;
  KIDS.forEach(k => {
    const btn = document.getElementById("ttBtn_" + k);
    if (btn) btn.classList.toggle("active", k === kidName);
  });
  syncTimetableMetaUI();
  renderTimetableTable();
  if (window.fbLoadTimetable) window.fbLoadTimetable(kidName);
}

function syncTimetableMetaUI() {
  const data = ttStore[ttCurrentKid];
  const titleEl = document.getElementById("ttTitleInput");
  const dateEl = document.getElementById("ttDateInput");
  const titleText = document.getElementById("ttSheetTitleText");
  const dateText = document.getElementById("ttSheetDateText");
  if (titleEl) titleEl.value = data.title || "";
  if (dateEl) dateEl.value = data.date || TODAY;
  if (titleText) titleText.textContent = data.title || (ttCurrentKid + " 시간표");
  if (dateText) dateText.textContent = (data.date || TODAY).replace(/-/g, ". ") + ".";
}

function onTimetableMetaChange() {
  const data = ttStore[ttCurrentKid];
  data.title = document.getElementById("ttTitleInput").value;
  data.date = document.getElementById("ttDateInput").value || TODAY;
  syncTimetableMetaUI();
}

function syncColorPaletteUI(color) {
  document.querySelectorAll(".tt-color-dot").forEach(dot => {
    dot.classList.toggle("active", dot.getAttribute("data-color") === (color || ""));
  });
}

function applyColorToTargetBlock(color) {
  const target = ttColorTargetBlock || ttSelectedBlock;
  if (!target) return;

  const data = ttStore[ttCurrentKid];
  const sample = data.cells[`${target.dayIdx}_${target.startIdx}`] || { text: "", color: "" };
  const nextColor = (sample.color || "") === color ? "" : color;

  for (let s = target.startIdx; s <= target.endIdx; s++) {
    const key = `${target.dayIdx}_${s}`;
    const cur = data.cells[key] || { text: "", color: "" };
    data.cells[key] = {
      text: cur.text,
      color: nextColor
    };
  }

  ttActiveColor = nextColor;
  ttColorModeActive = nextColor !== "";
  ttSelectedBlock = { dayIdx: target.dayIdx, startIdx: target.startIdx, endIdx: target.endIdx };
  ttColorTargetBlock = { dayIdx: target.dayIdx, startIdx: target.startIdx, endIdx: target.endIdx };
  syncColorPaletteUI(nextColor);

  const activeInput = document.getElementById("ttActiveInput");
  const draftText = activeInput ? activeInput.value : null;

  renderTimetableTable();

  if (ttEditingCell && draftText !== null) {
    const nextInput = document.getElementById("ttActiveInput");
    if (nextInput) {
      nextInput.value = draftText;
      nextInput.focus();
    }
  }

  const st = document.getElementById("ttSaveStatus");
  if (st) {
    st.textContent = `${TT_DAYS[target.dayIdx]} ${TT_SLOTS[target.startIdx]} 색상 반영됨 (저장 필요)`;
  }
}

function pickTimetableColor(color) {
  ttActiveColor = color;
  ttColorModeActive = color !== "";
  syncColorPaletteUI(color);

  if (ttColorTargetBlock || ttSelectedBlock) {
    applyColorToTargetBlock(color);
  }
}

function getSelectedRangeBounds() {
  const daySel = document.getElementById("ttRangeDay");
  const startSel = document.getElementById("ttRangeStart");
  const endSel = document.getElementById("ttRangeEnd");
  const dIdx = daySel ? parseInt(daySel.value, 10) : 0;
  const s1 = startSel ? parseInt(startSel.value, 10) : 0;
  const s2 = endSel ? parseInt(endSel.value, 10) : 0;

  const safeD = Number.isNaN(dIdx) ? 0 : dIdx;
  const startIdx = Number.isNaN(s1) ? 0 : s1;
  const rawEnd = Number.isNaN(s2) ? startIdx : s2;
  const endIdx = rawEnd > startIdx ? rawEnd - 1 : startIdx;

  return { dIdx: safeD, startIdx, endIdx };
}

// 특정 (dIdx, sIdx)가 속한 연속 병합 블록의 범위를 계산
function findMergedBlockRange(dIdx, sIdx) {
  const data = ttStore[ttCurrentKid];
  const base = data.cells[`${dIdx}_${sIdx}`] || { text: "", color: "" };
  const baseText = base.text.trim();
  const baseColor = base.color || "";

  // 빈 칸이면서 색도 없으면 해당 칸 하나만 선택
  if (!baseText && !baseColor) {
    return { dayIdx: dIdx, startIdx: sIdx, endIdx: sIdx, text: "", color: "" };
  }

  let startIdx = sIdx;
  while (startIdx > 0) {
    const prev = data.cells[`${dIdx}_${startIdx - 1}`] || { text: "", color: "" };
    if (prev.text.trim() === baseText && (prev.color || "") === baseColor) {
      startIdx -= 1;
    } else {
      break;
    }
  }

  let endIdx = sIdx;
  while (endIdx + 1 < TT_SLOTS.length) {
    const next = data.cells[`${dIdx}_${endIdx + 1}`] || { text: "", color: "" };
    if (next.text.trim() === baseText && (next.color || "") === baseColor) {
      endIdx += 1;
    } else {
      break;
    }
  }

  return { dayIdx: dIdx, startIdx, endIdx, text: base.text, color: baseColor };
}

function applyTimetableRange() {
  const { dIdx, startIdx, endIdx } = getSelectedRangeBounds();
  const textInput = document.getElementById("ttRangeText");
  const text = (textInput ? textInput.value : "").trim();
  const data = ttStore[ttCurrentKid];

  for (let s = startIdx; s <= endIdx; s++) {
    const key = `${dIdx}_${s}`;
    const prev = data.cells[key] || { text: "", color: "" };
    data.cells[key] = {
      text: text !== "" ? text : prev.text,
      color: ttColorModeActive ? ttActiveColor : prev.color
    };
  }

  ttSelectedBlock = { dayIdx: dIdx, startIdx, endIdx };
  ttColorTargetBlock = { dayIdx: dIdx, startIdx, endIdx };
  renderTimetableTable();
  const st = document.getElementById("ttSaveStatus");
  if (st) {
    const rangeLabel = startIdx === endIdx
      ? TT_SLOTS[startIdx]
      : `${TT_SLOTS[startIdx]}~${TT_SLOTS[endIdx]}`;
    st.textContent = `${TT_DAYS[dIdx]} ${rangeLabel} 적용됨 (저장 필요)`;
  }
}

function clearTimetableRange() {
  const { dIdx, startIdx, endIdx } = getSelectedRangeBounds();
  const data = ttStore[ttCurrentKid];

  let clearStart = startIdx;
  let clearEnd = endIdx;

  if (ttSelectedBlock && ttSelectedBlock.dayIdx === dIdx) {
    const block = findMergedBlockRange(dIdx, ttSelectedBlock.startIdx);
    if (block.startIdx === startIdx && block.endIdx === endIdx) {
      clearStart = block.startIdx;
      clearEnd = block.endIdx;
    }
  }

  for (let s = clearStart; s <= clearEnd; s++) {
    data.cells[`${dIdx}_${s}`] = { text: "", color: "" };
  }

  ttEditingCell = null;
  ttSelectedBlock = null;
  ttColorTargetBlock = null;
  renderTimetableTable();
  const st = document.getElementById("ttSaveStatus");
  if (st) {
    const rangeLabel = clearStart === clearEnd
      ? TT_SLOTS[clearStart]
      : `${TT_SLOTS[clearStart]}~${TT_SLOTS[clearEnd]}`;
    st.textContent = `${TT_DAYS[dIdx]} ${rangeLabel} 삭제됨 (저장 필요)`;
  }
}

function renderTimetableTable() {
  const tbody = document.getElementById("ttTableBody");
  if (!tbody) return;
  const data = ttStore[ttCurrentKid];

  const skipMap = {};
  const spans = {};

  for (let d = 0; d < TT_DAYS.length; d++) {
    let s = 0;
    while (s < TT_SLOTS.length) {
      const cur = data.cells[`${d}_${s}`] || { text: "", color: "" };
      const label = cur.text.trim();
      if (!label) {
        spans[`${d}_${s}`] = 1;
        s += 1;
        continue;
      }
      let end = s + 1;
      while (end < TT_SLOTS.length) {
        const nxt = data.cells[`${d}_${end}`] || { text: "", color: "" };
        if (nxt.text.trim() === label && (nxt.color || "") === (cur.color || "")) {
          skipMap[`${d}_${end}`] = true;
          end += 1;
        } else {
          break;
        }
      }
      spans[`${d}_${s}`] = end - s;
      s = end;
    }
  }

  let html = "";
  for (let s = 0; s < TT_SLOTS.length; s++) {
    html += `<tr><th>${TT_SLOTS[s]}</th>`;
    for (let d = 0; d < TT_DAYS.length; d++) {
      const key = `${d}_${s}`;
      if (skipMap[key]) continue;

      const cell = data.cells[key] || { text: "", color: "" };
      const rowSpan = spans[key] || 1;
      const isEditing = ttEditingCell && ttEditingCell.dayIdx === d && ttEditingCell.slotIdx === s;
      const isSelected = ttSelectedBlock &&
        ttSelectedBlock.dayIdx === d &&
        s >= ttSelectedBlock.startIdx &&
        s <= ttSelectedBlock.endIdx;
      const bgStyle = cell.color ? `background:${cell.color};` : "";
      const selStyle = isSelected ? "outline:2px solid #2563eb; outline-offset:-2px;" : "";

      if (isEditing) {
        html += `<td rowspan="${rowSpan}" style="${bgStyle}">` +
          `<input class="tt-cell-input" id="ttActiveInput" value="${escapeHtml(cell.text)}" ` +
          `onblur="commitTimetableCell(${d}, ${s}, this.value)" ` +
          `onkeydown="if(event.key==='Enter'){ event.preventDefault(); this.blur(); }" /></td>`;
      } else {
        html += `<td rowspan="${rowSpan}" class="tt-cell" style="${bgStyle}${selStyle}" ` +
          `onclick="selectTimetableBlockToRange(${d}, ${s})" ` +
          `ondblclick="startEditTimetableCell(${d}, ${s})">` +
          `${escapeHtml(cell.text)}</td>`;
      }
    }
    html += "</tr>";
  }

  tbody.innerHTML = html;
  const activeInput = document.getElementById("ttActiveInput");
  if (activeInput) {
    activeInput.focus();
    activeInput.select();
  }
}

// 클릭 시 병합 블록 정보를 상단 구간 설정 바에 세팅
function selectTimetableBlockToRange(dIdx, sIdx) {
  const data = ttStore[ttCurrentKid];
  const cell = data.cells[`${dIdx}_${sIdx}`] || { text: "", color: "" };
  const hasContent = !!(cell.text.trim() || cell.color);

  const block = hasContent
    ? findMergedBlockRange(dIdx, sIdx)
    : { dayIdx: dIdx, startIdx: sIdx, endIdx: sIdx, text: "", color: "" };

  ttSelectedBlock = { dayIdx: block.dayIdx, startIdx: block.startIdx, endIdx: block.endIdx };
  ttColorTargetBlock = { dayIdx: block.dayIdx, startIdx: block.startIdx, endIdx: block.endIdx };

  const endSelectIdx = Math.min(block.endIdx + 1, TT_SLOTS.length - 1);

  const daySel = document.getElementById("ttRangeDay");
  const startSel = document.getElementById("ttRangeStart");
  const endSel = document.getElementById("ttRangeEnd");
  const textInp = document.getElementById("ttRangeText");

  if (daySel) daySel.value = String(block.dayIdx);
  if (startSel) startSel.value = String(block.startIdx);
  if (endSel) endSel.value = String(endSelectIdx);
  if (textInp) textInp.value = block.text || "";

  ttActiveColor = block.color || "";
  ttColorModeActive = false;
  syncColorPaletteUI(block.color || "");
  renderTimetableTable();

  const st = document.getElementById("ttSaveStatus");
  if (st) {
    const label = block.startIdx === block.endIdx
      ? TT_SLOTS[block.startIdx]
      : `${TT_SLOTS[block.startIdx]}~${TT_SLOTS[endSelectIdx]}`;
    st.textContent = hasContent
      ? `${TT_DAYS[block.dayIdx]} ${label} 블록 불러옴`
      : `${TT_DAYS[block.dayIdx]} ${TT_SLOTS[block.startIdx]} 단일 칸 선택됨`;
  }
}

// 더블클릭 시 해당 블록 전체를 같은 텍스트로 직접 수정
function startEditTimetableCell(dIdx, sIdx) {
  const block = findMergedBlockRange(dIdx, sIdx);
  ttSelectedBlock = { dayIdx: block.dayIdx, startIdx: block.startIdx, endIdx: block.endIdx };
  ttColorTargetBlock = { dayIdx: block.dayIdx, startIdx: block.startIdx, endIdx: block.endIdx };
  ttEditingCell = { dayIdx: block.dayIdx, slotIdx: block.startIdx };

  ttActiveColor = block.color || "";
  syncColorPaletteUI(block.color || "");
  renderTimetableTable();
}

function commitTimetableCell(dIdx, sIdx, value) {
  const block = findMergedBlockRange(dIdx, sIdx);
  const data = ttStore[ttCurrentKid];
  const nextText = String(value || "").trim();

  for (let s = block.startIdx; s <= block.endIdx; s++) {
    const key = `${block.dayIdx}_${s}`;
    const cur = data.cells[key] || { text: "", color: "" };
    data.cells[key] = {
      text: nextText,
      color: nextText ? cur.color : ""
    };
  }

  ttEditingCell = null;
  ttColorTargetBlock = null;
  renderTimetableTable();
}

async function saveTimetable() {
  if (ttEditingCell) {
    const inp = document.getElementById("ttActiveInput");
    if (inp) commitTimetableCell(ttEditingCell.dayIdx, ttEditingCell.slotIdx, inp.value);
  }
  if (window.fbSaveTimetable) {
    await window.fbSaveTimetable(ttCurrentKid, ttStore[ttCurrentKid]);
  }
}

function printTimetable() {
  if (ttEditingCell) {
    const inp = document.getElementById("ttActiveInput");
    if (inp) commitTimetableCell(ttEditingCell.dayIdx, ttEditingCell.slotIdx, inp.value);
  }
  window.print();
}

window.applyLoadedTimetable = function(kidName, rawData) {
  ttStore[kidName] = normalizeTimetableData(kidName, rawData);
  if (kidName === ttCurrentKid) {
    syncTimetableMetaUI();
    renderTimetableTable();
  }
};

initTimetableRangeSelects();
