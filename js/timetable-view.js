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
let ttSelectedBlock = null;
let ttColorTargetBlock = null;
let ttLoadedSlotName = null; // 불러온 시점의 원본 시간표 이름

// 아이별 여러 시간표 보관: { activeSlotId, slots: { [slotId]: { id, name, cells } } }
let ttStore = {
  홍리안: createEmptyKidSchedules("홍리안"),
  홍지운: createEmptyKidSchedules("홍지운")
};

function makeSlotId(name) {
  const base = String(name || "기본시간표")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || ("slot_" + Date.now());
}

function createEmptyCells() {
  const cells = {};
  TT_DAYS.forEach((_, dIdx) => {
    TT_SLOTS.forEach((_, sIdx) => {
      cells[`${dIdx}_${sIdx}`] = { text: "", color: "" };
    });
  });
  return cells;
}

function createEmptyKidSchedules(kidName) {
  const defaultName = kidName === "홍리안" ? "리안이 시간표" : "지운이 시간표";
  const defaultId = "default";
  return {
    activeSlotId: defaultId,
    slots: {
      [defaultId]: { id: defaultId, name: defaultName, cells: createEmptyCells() }
    }
  };
}

function normalizeKidSchedules(kidName, raw) {
  const fallback = createEmptyKidSchedules(kidName);
  if (!raw) return fallback;

  // 구버전 단일 시간표 문서(title, cells) 호환
  if (raw.cells && !raw.slots) {
    const legacyName = raw.title || (kidName === "홍리안" ? "리안이 시간표" : "지운이 시간표");
    const cells = createEmptyCells();
    Object.keys(cells).forEach(k => {
      if (raw.cells[k]) {
        cells[k] = {
          text: String(raw.cells[k].text || ""),
          color: String(raw.cells[k].color || "")
        };
      }
    });
    return {
      activeSlotId: "default",
      slots: { default: { id: "default", name: legacyName, cells } }
    };
  }

  const rawSlots = raw.slots && typeof raw.slots === "object" ? raw.slots : {};
  const slots = {};
  Object.keys(rawSlots).forEach(slotId => {
    const s = rawSlots[slotId] || {};
    const cells = createEmptyCells();
    const src = s.cells || {};
    Object.keys(cells).forEach(k => {
      if (src[k]) {
        cells[k] = {
          text: String(src[k].text || ""),
          color: String(src[k].color || "")
        };
      }
    });
    slots[slotId] = {
      id: slotId,
      name: String(s.name || s.title || slotId),
      cells
    };
  });

  if (!Object.keys(slots).length) {
    return fallback;
  }

  const activeSlotId = slots[raw.activeSlotId] ? raw.activeSlotId : Object.keys(slots)[0];
  return { activeSlotId, slots };
}

function getActiveSlot(kidName = ttCurrentKid) {
  const kidData = ttStore[kidName];
  if (!kidData.slots[kidData.activeSlotId]) {
    const firstKey = Object.keys(kidData.slots)[0];
    kidData.activeSlotId = firstKey;
  }
  return kidData.slots[kidData.activeSlotId];
}

function initTimetableRangeSelects() {
  const startSel = document.getElementById("ttRangeStart");
  const endSel = document.getElementById("ttRangeEnd");
  if (!startSel || !endSel) return;

  const opts = TT_SLOTS.map((t, idx) => `<option value="${idx}">${t}</option>`).join("");
  startSel.innerHTML = opts;
  endSel.innerHTML = opts;
  startSel.value = "4";
  endSel.value = "12";
}

function renderTimetableSlotSelect() {
  const sel = document.getElementById("ttSlotSelect");
  if (!sel) return;
  const kidData = ttStore[ttCurrentKid];
  const entries = Object.values(kidData.slots);
  sel.innerHTML = entries
    .map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
    .join("");
  sel.value = kidData.activeSlotId;
}

function onTimetableSlotSelectChange() {
  // 드롭다운 선택만 바꾼 상태; [불러오기]를 누르면 해당 시간표로 전환
}

function loadSelectedTimetableSlot() {
  const sel = document.getElementById("ttSlotSelect");
  if (!sel || !sel.value) return;
  const kidData = ttStore[ttCurrentKid];
  if (!kidData.slots[sel.value]) return;

  kidData.activeSlotId = sel.value;
  ttLoadedSlotName = kidData.slots[sel.value].name || "";
  ttEditingCell = null;
  ttSelectedBlock = null;
  ttColorTargetBlock = null;
  syncTimetableMetaUI();
  renderTimetableTable();
  const st = document.getElementById("ttSaveStatus");
  if (st) st.textContent = `📂 "${kidData.slots[sel.value].name}" 불러옴`;
}

async function deleteSelectedTimetableSlot() {
  const sel = document.getElementById("ttSlotSelect");
  if (!sel || !sel.value) return;
  const kidData = ttStore[ttCurrentKid];
  const slotId = sel.value;
  const slotName = kidData.slots[slotId]?.name || slotId;

  if (Object.keys(kidData.slots).length <= 1) {
    alert("최소 1개의 시간표는 남겨두어야 합니다.");
    return;
  }
  if (!confirm(`"${slotName}" 시간표를 삭제할까요?`)) return;

  delete kidData.slots[slotId];
  kidData.activeSlotId = Object.keys(kidData.slots)[0];
  ttEditingCell = null;
  ttSelectedBlock = null;
  ttColorTargetBlock = null;
  renderTimetableSlotSelect();
  syncTimetableMetaUI();
  renderTimetableTable();

  if (window.fbSaveTimetable) {
    await window.fbSaveTimetable(ttCurrentKid, kidData);
  }
}

function switchTimetableKid(kidName) {
  ttCurrentKid = kidName;
  ttLoadedSlotName = null;
  ttEditingCell = null;
  ttSelectedBlock = null;
  ttColorTargetBlock = null;
  KIDS.forEach(k => {
    const btn = document.getElementById("ttBtn_" + k);
    if (btn) btn.classList.toggle("active", k === kidName);
  });
  renderTimetableSlotSelect();
  syncTimetableMetaUI();
  renderTimetableTable();
  if (window.fbLoadTimetable) window.fbLoadTimetable(kidName);
}

function syncTimetableMetaUI() {
  const slot = getActiveSlot();
  const titleEl = document.getElementById("ttTitleInput");
  const titleText = document.getElementById("ttSheetTitleText");
  if (titleEl) titleEl.value = slot.name || "";
  if (titleText) titleText.textContent = slot.name || (ttCurrentKid + " 시간표");
}

function onTimetableMetaChange() {
  const slot = getActiveSlot();
  const titleEl = document.getElementById("ttTitleInput");
  slot.name = titleEl ? titleEl.value : "";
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

  const slot = getActiveSlot();
  const sample = slot.cells[`${target.dayIdx}_${target.startIdx}`] || { text: "", color: "" };
  const nextColor = (sample.color || "") === color ? "" : color;

  for (let s = target.startIdx; s <= target.endIdx; s++) {
    const key = `${target.dayIdx}_${s}`;
    const cur = slot.cells[key] || { text: "", color: "" };
    slot.cells[key] = { text: cur.text, color: nextColor };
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
  if (st) st.textContent = `${TT_DAYS[target.dayIdx]} ${TT_SLOTS[target.startIdx]} 색상 반영됨 (저장 필요)`;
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

function findMergedBlockRange(dIdx, sIdx) {
  const slot = getActiveSlot();
  const base = slot.cells[`${dIdx}_${sIdx}`] || { text: "", color: "" };
  const baseText = base.text.trim();
  const baseColor = base.color || "";

  if (!baseText && !baseColor) {
    return { dayIdx: dIdx, startIdx: sIdx, endIdx: sIdx, text: "", color: "" };
  }

  let startIdx = sIdx;
  while (startIdx > 0) {
    const prev = slot.cells[`${dIdx}_${startIdx - 1}`] || { text: "", color: "" };
    if (prev.text.trim() === baseText && (prev.color || "") === baseColor) {
      startIdx -= 1;
    } else {
      break;
    }
  }

  let endIdx = sIdx;
  while (endIdx + 1 < TT_SLOTS.length) {
    const next = slot.cells[`${dIdx}_${endIdx + 1}`] || { text: "", color: "" };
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
  const slot = getActiveSlot();

  for (let s = startIdx; s <= endIdx; s++) {
    const key = `${dIdx}_${s}`;
    const prev = slot.cells[key] || { text: "", color: "" };
    slot.cells[key] = {
      text: text !== "" ? text : prev.text,
      color: ttColorModeActive ? ttActiveColor : prev.color
    };
  }

  ttSelectedBlock = { dayIdx: dIdx, startIdx, endIdx };
  ttColorTargetBlock = { dayIdx: dIdx, startIdx, endIdx };
  renderTimetableTable();
  const st = document.getElementById("ttSaveStatus");
  if (st) {
    const rangeLabel = startIdx === endIdx ? TT_SLOTS[startIdx] : `${TT_SLOTS[startIdx]}~${TT_SLOTS[endIdx]}`;
    st.textContent = `${TT_DAYS[dIdx]} ${rangeLabel} 적용됨 (저장 필요)`;
  }
}

function clearTimetableRange() {
  const { dIdx, startIdx, endIdx } = getSelectedRangeBounds();
  const slot = getActiveSlot();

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
    slot.cells[`${dIdx}_${s}`] = { text: "", color: "" };
  }

  ttEditingCell = null;
  ttSelectedBlock = null;
  ttColorTargetBlock = null;
  renderTimetableTable();
  const st = document.getElementById("ttSaveStatus");
  if (st) {
    const rangeLabel = clearStart === clearEnd ? TT_SLOTS[clearStart] : `${TT_SLOTS[clearStart]}~${TT_SLOTS[clearEnd]}`;
    st.textContent = `${TT_DAYS[dIdx]} ${rangeLabel} 삭제됨 (저장 필요)`;
  }
}

function renderTimetableTable() {
  const tbody = document.getElementById("ttTableBody");
  if (!tbody) return;
  const slot = getActiveSlot();

  const skipMap = {};
  const spans = {};

  for (let d = 0; d < TT_DAYS.length; d++) {
    let s = 0;
    while (s < TT_SLOTS.length) {
      const cur = slot.cells[`${d}_${s}`] || { text: "", color: "" };
      const label = cur.text.trim();
      if (!label) {
        spans[`${d}_${s}`] = 1;
        s += 1;
        continue;
      }
      let end = s + 1;
      while (end < TT_SLOTS.length) {
        const nxt = slot.cells[`${d}_${end}`] || { text: "", color: "" };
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

      const cell = slot.cells[key] || { text: "", color: "" };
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

function selectTimetableBlockToRange(dIdx, sIdx) {
  const slot = getActiveSlot();
  const cell = slot.cells[`${dIdx}_${sIdx}`] || { text: "", color: "" };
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
    const label = block.startIdx === block.endIdx ? TT_SLOTS[block.startIdx] : `${TT_SLOTS[block.startIdx]}~${TT_SLOTS[endSelectIdx]}`;
    st.textContent = hasContent ? `${TT_DAYS[block.dayIdx]} ${label} 블록 불러옴` : `${TT_DAYS[block.dayIdx]} ${TT_SLOTS[block.startIdx]} 단일 칸 선택됨`;
  }
}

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
  const slot = getActiveSlot();
  const nextText = String(value || "").trim();

  for (let s = block.startIdx; s <= block.endIdx; s++) {
    const key = `${block.dayIdx}_${s}`;
    const cur = slot.cells[key] || { text: "", color: "" };
    slot.cells[key] = { text: nextText, color: nextText ? cur.color : "" };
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

  const kidData = ttStore[ttCurrentKid];
  const currentSlot = getActiveSlot();
  const inputName = (document.getElementById("ttTitleInput")?.value || "").trim()
    || currentSlot?.name
    || (ttCurrentKid + " 시간표");

  const clonedCells = {};
  Object.keys(currentSlot.cells).forEach(k => {
    clonedCells[k] = { ...currentSlot.cells[k] };
  });

  // 1) 불러온 파일명과 동일하면 현재 슬롯에 덮어쓰기
  // 2) 파일명을 바꿨으면 새 슬롯으로 생성(이미 같은 이름의 다른 슬롯이 있으면 그 슬롯 ID 사용)
  let targetId = kidData.activeSlotId || "default";
  const isRenamedFromLoaded = ttLoadedSlotName !== null && inputName !== ttLoadedSlotName;

  if (isRenamedFromLoaded) {
    const matchedExisting = Object.values(kidData.slots).find(s => s.name === inputName);
    if (matchedExisting) {
      targetId = matchedExisting.id;
    } else {
      const candidateId = makeSlotId(inputName);
      targetId = kidData.slots[candidateId]
        ? `${candidateId}_${Date.now().toString().slice(-4)}`
        : candidateId;
    }
  }

  kidData.slots[targetId] = {
    id: targetId,
    name: inputName,
    cells: clonedCells
  };
  kidData.activeSlotId = targetId;
  ttLoadedSlotName = inputName;

  renderTimetableSlotSelect();
  syncTimetableMetaUI();

  if (window.fbSaveTimetable) {
    await window.fbSaveTimetable(ttCurrentKid, kidData);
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
  ttStore[kidName] = normalizeKidSchedules(kidName, rawData);
  if (kidName === ttCurrentKid) {
    const activeSlot = getActiveSlot(kidName);
    ttLoadedSlotName = activeSlot ? (activeSlot.name || "") : null;
    renderTimetableSlotSelect();
    syncTimetableMetaUI();
    renderTimetableTable();
  }
};

initTimetableRangeSelects();
renderTimetableSlotSelect();
syncTimetableMetaUI();
renderTimetableTable();
