let mealData = null;
let initialMealPhotoSaved = null;

let currentKidTodoItems = [];
let currentKidTodoRewards = [];
let currentMealReward = 0;
let todoPhotosByIdx = [];
let initialTodoPhotosSaved = [];
let todoSavedFlags = [];

let bigPhotoTarget = null;

function getSelectedKidDate() {
  const inp = document.getElementById("kidDateInput");
  return (inp && inp.value) ? inp.value : TODAY;
}

function onKidContextChange() {
  if (isSavingLock) return;
  if (window.fbLoadKidData) window.fbLoadKidData();
}

function updateKidMealRewardBadge() {
  const badge = document.getElementById("kidMealRewardBadge");
  if (badge) {
    badge.textContent = "+" + formatWon(currentMealReward);
  }
}

function setMealPreview(src, stateText) {
  const img = document.getElementById("mealImg");
  const hint = document.getElementById("mealHint");
  const st = document.getElementById("mealState");
  if (src) {
    img.src = src;
    img.style.display = "block";
    hint.style.display = "none";
    st.textContent = stateText || "선택됨";
    st.style.color = stateText === "저장됨" ? "#16a34a" : "#ea580c";
  } else {
    img.removeAttribute("src");
    img.style.display = "none";
    hint.style.display = "block";
    st.textContent = "미등록";
    st.style.color = "#94a3b8";
  }
}

function refreshTodoSlotUI(idx) {
  const img = document.getElementById("todoImg_" + idx);
  const hint = document.getElementById("todoHint_" + idx);
  const st = document.getElementById("todoState_" + idx);
  if (!img || !hint || !st) return;

  const src = todoPhotosByIdx[idx];
  const isSaved = !!todoSavedFlags[idx];
  if (src) {
    img.src = src;
    img.style.display = "block";
    hint.style.display = "none";
    st.textContent = isSaved ? "저장됨" : "선택됨";
    st.style.color = isSaved ? "#16a34a" : "#7c3aed";
  } else {
    img.removeAttribute("src");
    img.style.display = "none";
    hint.style.display = "block";
    st.textContent = "미등록";
    st.style.color = "#94a3b8";
  }
  updateOverallTodoState();
}

function updateOverallTodoState() {
  const total = todoPhotosByIdx.length;
  const done = todoPhotosByIdx.filter(Boolean).length;
  const overall = document.getElementById("todoOverallState");
  if (overall) {
    overall.textContent = done + " / " + total + " 완료";
    overall.style.color = (total > 0 && done === total) ? "#16a34a" : "#7c3aed";
  }
}

function renderKidTodoSlots(items, rewards, existingPhotos, legacyPhoto) {
  currentKidTodoItems = normalizeTodoItems(items);
  const rawRewards = Array.isArray(rewards) ? rewards : [];
  const photosArr = Array.isArray(existingPhotos) ? existingPhotos : [];
  const count = Math.max(currentKidTodoItems.length, photosArr.length, legacyPhoto ? 1 : 0);

  todoPhotosByIdx = [];
  initialTodoPhotosSaved = [];
  todoSavedFlags = [];
  currentKidTodoRewards = [];

  for (let i = 0; i < count; i++) {
    const p = photosArr[i] || (i === 0 ? legacyPhoto : null) || null;
    todoPhotosByIdx.push(p);
    initialTodoPhotosSaved.push(p);
    todoSavedFlags.push(!!p);
    currentKidTodoRewards.push(Math.max(0, Number(rawRewards[i]) || 0));
  }

  const container = document.getElementById("kidTodoSlotsContainer");
  if (!container) return;

  if (count === 0) {
    container.innerHTML =
      "<div style='padding:14px; text-align:center; background:#faf5ff; border:1px dashed #ddd6fe; border-radius:12px; font-size:12px; color:#7c3aed; font-weight:700;'>" +
      "아직 등록된 오늘의 할일이 없어요." +
      "</div>";
    updateOverallTodoState();
    return;
  }

  let html = "";
  for (let i = 0; i < count; i++) {
    const taskTitle = currentKidTodoItems[i] ? currentKidTodoItems[i] : ("할일 " + (i + 1));
    const rw = currentKidTodoRewards[i] || 0;
    html += "<div class='todo-sub-card'>";
    html += "  <div class='todo-sub-header'>";
    html += "    <span class='todo-sub-title'>" + (i + 1) + ". " + escapeHtml(taskTitle) + "</span>";
    html += "    <div style='display:flex; align-items:center; gap:6px;'>";
    html += "      <span class='reward-pill'>+" + formatWon(rw) + "</span>";
    html += "      <span id='todoState_" + i + "' style='font-size:12px; font-weight:800; color:#94a3b8;'>미등록</span>";
    html += "    </div>";
    html += "  </div>";
    html += "  <div class='mission-grid'>";
    html += "    <label for='todoFile_" + i + "' class='cam-btn cam-todo'>";
    html += "      <span style='font-size:24px;'>📷</span>";
    html += "      <span>할일 사진 찍기</span>";
    html += "    </label>";
    html += "    <input id='todoFile_" + i + "' type='file' accept='image/*' capture='environment' style='display:none;' onchange='onPickTodoPhoto(" + i + ", event)' />";
    html += "    <div class='preview-box' onclick='openBigPhoto(\"todo\", " + i + ")'>";
    html += "      <img id='todoImg_" + i + "' alt='할일 사진 " + (i + 1) + "' />";
    html += "      <span id='todoHint_" + i + "' style='font-size:12px; color:#94a3b8; text-align:center;'>버튼을 눌러<br>사진을 찍어주세요</span>";
    html += "    </div>";
    html += "  </div>";
    html += "</div>";
  }

  container.innerHTML = html;
  for (let i = 0; i < count; i++) {
    refreshTodoSlotUI(i);
  }
}

function onPickMealPhoto(e) {
  if (isSavingLock) return;
  const inputEl = e.target;
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  if (isAfterMealCutoff()) {
    alert("아침밥 사진은 오전 9시까지만 업로드할 수 있어요! (오전 9시 이후에는 공부/할일 사진만 업로드 가능합니다)");
    inputEl.value = "";
    return;
  }

  compress(file, function(dataUrl) {
    mealData = dataUrl;
    setMealPreview(dataUrl, "선택됨");
    inputEl.value = "";
  });
}

function onPickTodoPhoto(idx, e) {
  if (isSavingLock) return;
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  compress(file, function(dataUrl) {
    todoPhotosByIdx[idx] = dataUrl;
    todoSavedFlags[idx] = false;
    refreshTodoSlotUI(idx);
    e.target.value = "";
  });
}

function openBigPhoto(type, idx) {
  if (isSavingLock) return;
  bigPhotoTarget = { type, idx: typeof idx === "number" ? idx : null };
  const src = type === "meal" ? mealData : todoPhotosByIdx[idx];
  if (!src) return;

  const title = type === "meal"
    ? "🍚 아침밥 사진"
    : ("📌 " + (currentKidTodoItems[idx] || ("할일 " + (idx + 1))));

  document.getElementById("popTitle").textContent = title;
  document.getElementById("popBody").innerHTML =
    "<img src='" + src + "' style='max-width:100%; max-height:65vh; object-fit:contain; border-radius:10px; display:block; margin:0 auto;' />" +
    "<div style='margin-top:12px; display:flex; gap:8px; justify-content:center;'>" +
    "  <button type='button' onclick='removeBigPhoto()' style='border:1px solid #fecdd3; background:#fff1f2; color:#e11d48; padding:8px 14px; border-radius:10px; font-weight:800; cursor:pointer;'>🗑️ 사진 지우기</button>" +
    "  <button type='button' onclick='closePop()' style='border:none; background:#1e293b; color:#fff; padding:8px 16px; border-radius:10px; font-weight:800; cursor:pointer;'>닫기</button>" +
    "</div>";
  document.getElementById("popModal").style.display = "flex";
}

function removeBigPhoto() {
  if (!bigPhotoTarget || isSavingLock) return;
  if (bigPhotoTarget.type === "meal") {
    mealData = null;
    setMealPreview(null);
  } else if (bigPhotoTarget.type === "todo" && typeof bigPhotoTarget.idx === "number") {
    todoPhotosByIdx[bigPhotoTarget.idx] = null;
    todoSavedFlags[bigPhotoTarget.idx] = false;
    refreshTodoSlotUI(bigPhotoTarget.idx);
  }
  bigPhotoTarget = null;
  closePop();
}

async function savePhotos() {
  if (isSavingLock) return;

  const afterMealCutoff = isAfterMealCutoff();
  const hasNewMealPhoto = !!(mealData && mealData !== initialMealPhotoSaved);
  const effectiveMealData = (afterMealCutoff && hasNewMealPhoto)
    ? (initialMealPhotoSaved || null)
    : (mealData || null);

  if (afterMealCutoff && hasNewMealPhoto) {
    mealData = effectiveMealData;
    setMealPreview(effectiveMealData, effectiveMealData ? "저장됨" : null);
  }

  const hasAnyTodo = todoPhotosByIdx.some(Boolean);
  if (!effectiveMealData && !hasAnyTodo) {
    if (afterMealCutoff && hasNewMealPhoto) {
      alert("오전 9시 이후에는 아침밥 사진을 업로드할 수 없어요. 공부/할일 사진만 업로드해 주세요!");
    } else {
      alert("아침밥 사진이나 할일 사진을 먼저 찍어주세요!");
    }
    return;
  }

  const name = document.getElementById("childSelect").value;
  const verified = await verifyFaceIdPasskey(name);
  if (!verified) {
    return;
  }

  showCuteLoading(name);
  if (window.fbSave) {
    await window.fbSave({ allowNewMeal: !afterMealCutoff });
  } else {
    hideCuteLoading();
  }
}
