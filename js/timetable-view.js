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
let ttEditingCell = null; // { dayIdx, slotIdx }
let ttStore = {
  홍리안: createEmptyTimetable("리안이 시간표"),
  홍지운: createEmptyTimetable("지운이 시간표")
};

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

function pickTimetableColor(color) {
  ttActiveColor = color;
  document.querySelectorAll(".tt-color-dot").forEach(dot => {
    dot.classList.toggle("active", dot.getAttribute("data-color") === color);
  });
}

function renderTimetableTable() {
  const tbody = document.getElementById("ttTableBody");
  if (!tbody) return;
  const data = ttStore[ttCurrentKid];

  // 요일별로 같은 텍스트+색상이 연속되면 rowspan으로 묶어 이미지처럼 표시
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
        if (nxt.text.trim() === label && nxt.color === cur.color) {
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
      const bgStyle = cell.color ? `background:${cell.color};` : "";

      if (isEditing) {
        html += `<td rowspan="${rowSpan}" style="${bgStyle}">` +
          `<input class="tt-cell-input" id="ttActiveInput" value="${escapeHtml(cell.text)}" ` +
          `onblur="commitTimetableCell(${d}, ${s}, this.value)" ` +
          `onkeydown="if(event.key==='Enter'){ event.preventDefault(); this.blur(); }" /></td>`;
      } else {
        html += `<td rowspan="${rowSpan}" class="tt-cell" style="${bgStyle}" onclick="startEditTimetableCell(${d}, ${s})">` +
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

function startEditTimetableCell(dIdx, sIdx) {
  const data = ttStore[ttCurrentKid];
  const key = `${dIdx}_${sIdx}`;
  const cur = data.cells[key] || { text: "", color: "" };

  // 팔레트에서 색을 고른 상태면 클릭 시 해당 색상도 함께 반영(같은 색 다시 누르면 해제)
  if (ttActiveColor !== undefined && document.querySelector(".tt-color-dot.active")?.getAttribute("data-color") !== "") {
    cur.color = cur.color === ttActiveColor ? "" : ttActiveColor;
    data.cells[key] = cur;
  }

  ttEditingCell = { dayIdx: dIdx, slotIdx: sIdx };
  renderTimetableTable();
}

function commitTimetableCell(dIdx, sIdx, value) {
  const data = ttStore[ttCurrentKid];
  const key = `${dIdx}_${sIdx}`;
  const cur = data.cells[key] || { text: "", color: "" };
  cur.text = String(value || "").trim();
  data.cells[key] = cur;
  ttEditingCell = null;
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
