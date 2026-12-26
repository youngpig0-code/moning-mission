import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBA_SgB4qFaT5X_aUxpyHjqG5VIYD2KgQw",
  authDomain: "morning-mission-2c6ea.firebaseapp.com",
  projectId: "morning-mission-2c6ea",
  storageBucket: "morning-mission-2c6ea.firebasestorage.app",
  messagingSenderId: "338264773151",
  appId: "1:338264773151:web:f590cd987772de5ff1bb2a",
  measurementId: "G-5RFF32328E"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

window.fbAdminLogin = async function(email, password) {
  await signInWithEmailAndPassword(auth, email, password);
};

window.fbAdminLogout = async function() {
  await signOut(auth);
};

onAuthStateChanged(auth, async (user) => {
  const lockCard = document.getElementById("lockCard");
  const dashCard = document.getElementById("dashCard");
  const emailBadge = document.getElementById("adminUserEmailBadge");

  if (user) {
    adminOpen = true;
    if (lockCard) lockCard.style.display = "none";
    if (dashCard) dashCard.style.display = "block";
    if (emailBadge) emailBadge.textContent = "🔐 " + (user.email || "관리자 인증됨");
    if (document.getElementById("adminSection").style.display !== "none" && window.fbLoadAdmin) {
      await window.fbLoadAdmin();
    }
  } else {
    adminOpen = false;
    if (lockCard) lockCard.style.display = "block";
    if (dashCard) dashCard.style.display = "none";
    const pwInput = document.getElementById("pwInput");
    if (pwInput) pwInput.value = "";
  }
});

const passkeyCache = {};

async function fetchKidPasskeyDoc(kidName) {
  const snap = await getDoc(doc(db, "passkeys", kidName));
  if (!snap.exists()) {
    passkeyCache[kidName] = null;
    return null;
  }
  const credId = snap.data().credId || null;
  passkeyCache[kidName] = credId;
  return credId;
}

window.fbGetCachedKidPasskey = async function(kidName) {
  if (typeof passkeyCache[kidName] !== "undefined") {
    return passkeyCache[kidName];
  }
  return await fetchKidPasskeyDoc(kidName);
};

window.fbSaveKidPasskey = async function(kidName, credIdB64) {
  await setDoc(doc(db, "passkeys", kidName), {
    kidName,
    credId: credIdB64,
    updatedAt: new Date().toISOString()
  });
  passkeyCache[kidName] = credIdB64;
};

window.fbDeleteKidPasskey = async function(kidName) {
  await deleteDoc(doc(db, "passkeys", kidName));
  passkeyCache[kidName] = null;
};

window.fbRefreshPasskeyUI = async function() {
  const map = {};
  for (const kidName of KIDS) {
    map[kidName] = await fetchKidPasskeyDoc(kidName);
  }
  renderPasskeyStatusBadges(map);
};

window.fbLoadTimetable = async function(kidName) {
  try {
    const snap = await getDoc(doc(db, "schedules", kidName));
    if (window.applyLoadedTimetable) {
      window.applyLoadedTimetable(kidName, snap.exists() ? snap.data() : null);
    }
  } catch (e) {
    console.error("시간표 불러오기 오류:", e);
  }
};

window.fbSaveTimetable = async function(kidName, payload) {
  const statusEl = document.getElementById("ttSaveStatus");
  try {
    const activeSlotId = payload.activeSlotId || "default";
    const slots = payload.slots || {};
    const activeName = slots[activeSlotId]?.name || (kidName + " 시간표");

    await setDoc(doc(db, "schedules", kidName), {
      kidName,
      activeSlotId,
      slots,
      title: activeName,
      updatedAt: new Date().toISOString()
    });
    if (statusEl) statusEl.textContent = `✅ "${activeName}" 저장됨`;
  } catch (e) {
    alert("시간표 저장 오류: " + e.message);
  }
};

async function fetchFixedRoutinesDoc() {
  const snap = await getDoc(doc(db, "daily_todos", "fixed_routines"));
  if (!snap.exists()) return { routines: [], mealReward: 0 };
  const data = snap.data();
  return {
    routines: normalizeFixedRoutines(data.items),
    mealReward: Math.max(0, Number(data.mealReward) || 0)
  };
}

window.fbSaveFixedRoutines = async function() {
  onMealRewardChange();
  await setDoc(doc(db, "daily_todos", "fixed_routines"), {
    items: normalizeFixedRoutines(fixedRoutineList),
    mealReward: adminMealReward,
    updatedAt: new Date().toISOString()
  }, { merge: true });
  const st = document.getElementById("fixedRoutineStatus");
  if (st) st.textContent = "고정·요일반복 설정 저장됨";
};

async function fetchTodoForDate(dateStr) {
  const snap = await getDoc(doc(db, "daily_todos", dateStr));
  if (!snap.exists()) {
    return { hasSavedDoc: false, 홍리안: [], 홍지운: [], rewards: { 홍리안: [], 홍지운: [] }, mealReward: null };
  }
  const data = snap.data();
  const rewardsRaw = data.rewards || {};
  return {
    hasSavedDoc: true,
    홍리안: normalizeTodoItems(data["홍리안"]),
    홍지운: normalizeTodoItems(data["홍지운"]),
    rewards: {
      홍리안: Array.isArray(rewardsRaw["홍리안"]) ? rewardsRaw["홍리안"].map(n => Math.max(0, Number(n) || 0)) : [],
      홍지운: Array.isArray(rewardsRaw["홍지운"]) ? rewardsRaw["홍지운"].map(n => Math.max(0, Number(n) || 0)) : []
    },
    mealReward: typeof data.mealReward !== "undefined" && data.mealReward !== null ? Math.max(0, Number(data.mealReward) || 0) : null
  };
}

function resolveKidTodosForDate(kidName, dateStr, todoDoc, fixedDoc, missionDoc) {
  if (todoDoc && todoDoc.hasSavedDoc) {
    return {
      items: todoDoc[kidName] || [],
      rewards: (todoDoc.rewards && todoDoc.rewards[kidName]) || [],
      isRecurringAuto: false
    };
  }
  const autoList = getAutoRecurringItemsForDate(fixedDoc && fixedDoc.routines, dateStr);
  if (autoList.length) {
    return {
      items: autoList.map(r => r.text),
      rewards: autoList.map(r => r.reward),
      isRecurringAuto: true
    };
  }
  return {
    items: normalizeTodoItems(missionDoc && missionDoc.todoItems),
    rewards: Array.isArray(missionDoc && missionDoc.todoRewards) ? missionDoc.todoRewards : [],
    isRecurringAuto: false
  };
}

window.fbLoadKidData = async function() {
  const name = document.getElementById("childSelect").value;
  const targetDate = getSelectedKidDate();
  try {
    await fetchKidPasskeyDoc(name);
    const fixedDoc = await fetchFixedRoutinesDoc();
    const todoDoc = await fetchTodoForDate(targetDate);

    currentMealReward = todoDoc.mealReward !== null ? todoDoc.mealReward : fixedDoc.mealReward;
    updateKidMealRewardBadge();

    const snap = await getDoc(doc(db, "morning_missions", targetDate + "_" + name));
    const d = snap.exists() ? snap.data() : null;

    const resolved = resolveKidTodosForDate(name, targetDate, todoDoc, fixedDoc, d);
    const existingTodoPhotos = Array.isArray(d && d.todoPhotos) ? d.todoPhotos : [];
    const legacyTodoPhoto = (d && d.todoPhoto) || null;

    renderKidTodoSlots(resolved.items, resolved.rewards, existingTodoPhotos, legacyTodoPhoto);

    if (d && d.mealPhoto) {
      mealData = d.mealPhoto;
      initialMealPhotoSaved = d.mealPhoto;
      setMealPreview(d.mealPhoto, "저장됨");
    } else {
      mealData = null;
      initialMealPhotoSaved = null;
      setMealPreview(null);
    }

    if (d && (d.mealPhoto || legacyTodoPhoto || existingTodoPhotos.some(Boolean))) {
      document.getElementById("statusMsg").textContent = "✨ " + targetDate + " 저장된 사진이 있어요! 사진을 누르면 크게 보여요.";
    } else {
      document.getElementById("statusMsg").textContent = "👋 안녕 " + name + "! " + targetDate + " 미션 사진을 찍어 올려주세요!";
    }
  } catch (e) {
    console.error(e);
  }
};

window.fbSave = async function(options) {
  const allowNewMeal = options && typeof options.allowNewMeal === "boolean"
    ? options.allowNewMeal
    : !isAfterMealCutoff();

  const name = document.getElementById("childSelect").value;
  const targetDate = getSelectedKidDate();
  try {
    const cleanTodoPhotos = todoPhotosByIdx.map(p => p || null);

    const hasNewMeal = !!(mealData && mealData !== initialMealPhotoSaved);
    const finalMealPhoto = (!allowNewMeal && hasNewMeal)
      ? (initialMealPhotoSaved || null)
      : (mealData || null);

    let effectiveMealReward = Math.max(0, Number(currentMealReward) || 0);
    if (effectiveMealReward === 0) {
      const todoDoc = await fetchTodoForDate(targetDate);
      if (todoDoc.mealReward !== null) {
        effectiveMealReward = todoDoc.mealReward;
      } else {
        const fixedDoc = await fetchFixedRoutinesDoc();
        effectiveMealReward = fixedDoc.mealReward;
      }
      currentMealReward = effectiveMealReward;
      updateKidMealRewardBadge();
    }

    let earnedTotal = 0;
    const earnedBreakdown = [];

    if (finalMealPhoto && finalMealPhoto !== initialMealPhotoSaved) {
      earnedTotal += effectiveMealReward;
      earnedBreakdown.push({ label: "아침밥 완료", amount: effectiveMealReward });
    }

    for (let i = 0; i < cleanTodoPhotos.length; i++) {
      const curPhoto = cleanTodoPhotos[i];
      const prevPhoto = initialTodoPhotosSaved[i] || null;
      if (curPhoto && curPhoto !== prevPhoto) {
        const rw = Math.max(0, Number(currentKidTodoRewards[i]) || 0);
        const taskName = currentKidTodoItems[i]
          ? ("할일 " + (i + 1) + ": " + currentKidTodoItems[i])
          : ("할일 " + (i + 1));
        earnedTotal += rw;
        earnedBreakdown.push({ label: taskName, amount: rw });
      }
    }

    const payload = {
      date: targetDate,
      childName: name,
      mealPhoto: finalMealPhoto,
      mealReward: effectiveMealReward,
      studyPhoto: null,
      todoPhotos: cleanTodoPhotos,
      todoPhoto: cleanTodoPhotos[0] || null,
      todoItems: currentKidTodoItems,
      todoRewards: currentKidTodoRewards,
      updatedAt: new Date().toISOString()
    };

    const totalBytes = estimateUtf8Bytes(JSON.stringify(payload));
    if (totalBytes > MAX_DOC_BYTES) {
      hideCuteLoading();
      alert("한 번에 저장할 수 있는 최대 용량(1MB)을 넘었습니다. 사진 수를 조금 줄여 저장해 주세요!");
      return;
    }

    await setDoc(doc(db, "morning_missions", targetDate + "_" + name), payload, { merge: true });

    const settleRef = doc(db, "allowance_settlements", targetDate);
    const settleSnap = await getDoc(settleRef);
    if (!settleSnap.exists()) {
      await setDoc(settleRef, { date: targetDate, settled: false });
    }

    mealData = finalMealPhoto;
    initialMealPhotoSaved = finalMealPhoto;
    initialTodoPhotosSaved = [...cleanTodoPhotos];
    setMealPreview(finalMealPhoto, finalMealPhoto ? "저장됨" : null);
    todoSavedFlags = cleanTodoPhotos.map(p => !!p);
    for (let i = 0; i < todoPhotosByIdx.length; i++) {
      refreshTodoSlotUI(i);
    }

    hideCuteLoading();
    openRewardModal(earnedTotal, earnedBreakdown, name);
  } catch (e) {
    hideCuteLoading();
    alert("저장 오류: " + e.message);
  }
};

window.fbSaveDailyTodos = async function() {
  const dateStr = document.getElementById("adminDate").value;
  if (!dateStr) return;

  addTodoItem("홍리안");
  addTodoItem("홍지운");
  onMealRewardChange();

  const rianItems = getCombinedAdminTodoList("홍리안");
  const jiwoonItems = getCombinedAdminTodoList("홍지운");

  const rianRewards = rianItems.map(item => Math.max(0, Number((adminTodoRewards["홍리안"] || {})[item]) || 0));
  const jiwoonRewards = jiwoonItems.map(item => Math.max(0, Number((adminTodoRewards["홍지운"] || {})[item]) || 0));

  await setDoc(doc(db, "daily_todos", dateStr), {
    date: dateStr,
    mealReward: adminMealReward,
    "홍리안": rianItems,
    "홍지운": jiwoonItems,
    rewards: {
      "홍리안": rianRewards,
      "홍지운": jiwoonRewards
    },
    updatedAt: new Date().toISOString()
  }, { merge: true });

  await window.fbSaveFixedRoutines();

  document.getElementById("todoSaveStatus").textContent = "✅ " + dateStr + " 할일·용돈이 저장되었습니다.";
  await window.fbLoadAdminDate(dateStr);
  if (dateStr === getSelectedKidDate() && window.fbLoadKidData) {
    await window.fbLoadKidData();
  }
};

async function refreshCalendarMaps(fixedDoc) {
  dailyMissionSummaryMap = {};
  settlementFlagsMap = {};

  const todoSnap = await getDocs(collection(db, "daily_todos"));
  const dailyTodoByDate = {};
  todoSnap.forEach(s => {
    if (s.id === "fixed_routines") return;
    const data = s.data();
    if (data.date) {
      const rewardsRaw = data.rewards || {};
      dailyTodoByDate[data.date] = {
        hasSavedDoc: true,
        홍리안: normalizeTodoItems(data["홍리안"]),
        홍지운: normalizeTodoItems(data["홍지운"]),
        rewards: {
          홍리안: Array.isArray(rewardsRaw["홍리안"]) ? rewardsRaw["홍리안"].map(n => Math.max(0, Number(n) || 0)) : [],
          홍지운: Array.isArray(rewardsRaw["홍지운"]) ? rewardsRaw["홍지운"].map(n => Math.max(0, Number(n) || 0)) : []
        },
        mealReward: typeof data.mealReward !== "undefined" && data.mealReward !== null ? Math.max(0, Number(data.mealReward) || 0) : null
      };
    }
  });

  const qs = await getDocs(collection(db, "morning_missions"));
  qs.forEach(s => {
    const data = s.data();
    if (!data.date) return;
    const dt = data.date;
    if (!dailyMissionSummaryMap[dt]) {
      dailyMissionSummaryMap[dt] = { hasPhoto: false, rianEarned: 0, jiwoonEarned: 0 };
    }

    const calc = calcKidEarnedFromMission(data, dailyTodoByDate[dt] || null, fixedDoc || null);
    if (calc.hasAnyPhoto) {
      dailyMissionSummaryMap[dt].hasPhoto = true;
      if (data.childName === "홍리안") {
        dailyMissionSummaryMap[dt].rianEarned += calc.earned;
      } else if (data.childName === "홍지운") {
        dailyMissionSummaryMap[dt].jiwoonEarned += calc.earned;
      }
    }
  });

  Object.keys(dailyMissionSummaryMap).forEach(dt => {
    if (!dailyMissionSummaryMap[dt].hasPhoto) {
      delete dailyMissionSummaryMap[dt];
    }
  });

  const sqs = await getDocs(collection(db, "allowance_settlements"));
  sqs.forEach(s => {
    const data = s.data();
    if (data.date) {
      settlementFlagsMap[data.date] = !!data.settled;
    }
  });

  Object.keys(dailyMissionSummaryMap).forEach(dt => {
    if (typeof settlementFlagsMap[dt] === "undefined") {
      settlementFlagsMap[dt] = false;
    }
  });
}

window.fbLoadAdmin = async function() {
  if (!auth.currentUser) return;
  await window.fbRefreshPasskeyUI();
  await window.fbLoadTimetable(ttCurrentKid || "홍리안");

  const fixedDoc = await fetchFixedRoutinesDoc();
  fixedRoutineList = fixedDoc.routines;
  adminMealReward = fixedDoc.mealReward;
  document.getElementById("mealRewardInput").value = adminMealReward;
  renderFixedMasterChips();

  await refreshCalendarMaps(fixedDoc);
  const d = document.getElementById("adminDate").value || TODAY;
  calYear = parseInt(d.slice(0, 4), 10);
  calMonth = parseInt(d.slice(5, 7), 10) - 1;
  renderPhotoCalendar();
  await window.fbLoadAdminDate(d);
};

window.fbToggleSettlement = async function() {
  const dateStr = document.getElementById("adminDate").value;
  if (!dateStr || !dailyMissionSummaryMap[dateStr]) return;

  recomputeCalendarSummary();
  const currentlySettled = !!(calendarDisplayMap[dateStr] && calendarDisplayMap[dateStr].isSettled);
  const sortedDates = Object.keys(dailyMissionSummaryMap).sort();

  if (!currentlySettled) {
    for (const dt of sortedDates) {
      if (dt <= dateStr) {
        settlementFlagsMap[dt] = true;
        await setDoc(doc(db, "allowance_settlements", dt), {
          date: dt,
          settled: true,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }
    }
    renderPhotoCalendar();
    alert(dateStr + " 및 이전 미션이 정산완료 처리되었습니다!");
  } else {
    for (const dt of sortedDates) {
      if (dt >= dateStr) {
        settlementFlagsMap[dt] = false;
        await setDoc(doc(db, "allowance_settlements", dt), {
          date: dt,
          settled: false,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }
    }
    renderPhotoCalendar();
    alert(dateStr + " 정산완료가 취소되었습니다.");
  }
};

window.fbLoadAdminDate = async function(dateStr) {
  if (!dateStr) return;
  updateSettleButtonUI(dateStr);

  const fixedDoc = await fetchFixedRoutinesDoc();
  if (!fixedRoutineList.length && fixedDoc.routines.length) {
    fixedRoutineList = fixedDoc.routines;
    renderFixedMasterChips();
  }

  const todoDoc = await fetchTodoForDate(dateStr);
  adminMealReward = todoDoc.mealReward !== null ? todoDoc.mealReward : fixedDoc.mealReward;
  document.getElementById("mealRewardInput").value = adminMealReward;

  const fixedSet = new Set(fixedRoutineList.map(r => r.text));
  const autoRecurring = getAutoRecurringItemsForDate(fixedRoutineList, dateStr);
  let usedAutoForAnyKid = false;

  KIDS.forEach(kidName => {
    let listToUse = [];
    let rewardsToUse = [];

    if (todoDoc.hasSavedDoc) {
      listToUse = todoDoc[kidName] || [];
      rewardsToUse = (todoDoc.rewards && todoDoc.rewards[kidName]) || [];
    } else if (autoRecurring.length) {
      usedAutoForAnyKid = true;
      listToUse = autoRecurring.map(r => r.text);
      rewardsToUse = autoRecurring.map(r => r.reward);
    }

    adminSelectedFixed[kidName] = listToUse.filter(item => fixedSet.has(item));
    adminCustomTodos[kidName] = listToUse.filter(item => !fixedSet.has(item));

    const rwMap = {};
    listToUse.forEach((item, idx) => {
      if (typeof rewardsToUse[idx] !== "undefined") {
        rwMap[item] = Math.max(0, Number(rewardsToUse[idx]) || 0);
      } else {
        rwMap[item] = getFixedRewardByText(item);
      }
    });
    adminTodoRewards[kidName] = rwMap;
  });

  renderFixedPickersForAllKids();
  renderAdminTodoChips("홍리안");
  renderAdminTodoChips("홍지운");

  const statusEl = document.getElementById("todoSaveStatus");
  if (todoDoc.hasSavedDoc) {
    statusEl.textContent = "현재 저장된 할일·용돈이 불러와졌습니다.";
  } else if (usedAutoForAnyKid) {
    const wdLabel = WEEKDAY_LABELS[getWeekdayFromDateStr(dateStr)];
    statusEl.textContent = "🔁 매주 " + wdLabel + "요일 반복 할일이 자동 채워졌습니다. 확인 후 [할일·용돈 저장]을 누르세요.";
  } else {
    statusEl.textContent = "① 고정 할일을 선택하고 ② 추가 할일과 용돈을 입력해 주세요.";
  }

  let html = "";
  for (const name of KIDS) {
    const snap = await getDoc(doc(db, "morning_missions", dateStr + "_" + name));
    const d = snap.exists() ? snap.data() : null;
    const resolved = resolveKidTodosForDate(name, dateStr, todoDoc, fixedDoc, d);
    const assignedItems = resolved.items;
    const assignedRewards = resolved.rewards;

    const savedTodoPhotos = Array.isArray(d && d.todoPhotos) ? d.todoPhotos : [];
    const legacyPhoto = (d && d.todoPhoto) || null;
    const photoCount = Math.max(
      assignedItems.length,
      savedTodoPhotos.length,
      legacyPhoto ? 1 : 0
    );

    html += "<div class='box'><div style='display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;'>";
    html += "<strong style='background:#fbbf24; padding:3px 9px; border-radius:8px;'>" + name + "</strong>";
    if (d) html += "<button type='button' class='del-btn' onclick=\"fbDelOne('" + dateStr + "','" + name + "')\">삭제</button>";
    html += "</div>";

    html += "<div style='margin-bottom:12px;'>";
    html += "<div style='font-size:12px; font-weight:800; color:#ea580c; margin-bottom:4px;'>🍚 1. 밥 사진 (" + formatWon(adminMealReward) + ")</div>";
    if (d && d.mealPhoto) {
      html += "<img src='" + d.mealPhoto + "' onclick=\"openAdminImg('" + dateStr + " " + name + " 밥 사진','" + d.mealPhoto + "')\" style='width:100%; max-width:220px; height:115px; object-fit:cover; border-radius:10px; cursor:pointer;' />";
    } else {
      html += "<div style='height:90px; background:#f8fafc; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:12px; color:#94a3b8;'>밥 사진 없음</div>";
    }
    html += "</div>";

    html += "<div>";
    html += "<div style='font-size:12px; font-weight:800; color:#6d28d9; margin-bottom:4px;'>📌 2. 오늘의 할일별 사진</div>";

    if (photoCount === 0) {
      html += "<div style='height:80px; background:#f8fafc; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:12px; color:#94a3b8;'>할일 및 사진 없음</div>";
    } else {
      html += "<div class='admin-todo-photo-grid'>";
      for (let i = 0; i < photoCount; i++) {
        const rw = Math.max(0, Number(assignedRewards[i]) || 0);
        const taskName = assignedItems[i]
          ? ("할일 " + (i + 1) + ": " + assignedItems[i] + " (" + formatWon(rw) + ")")
          : ("할일 " + (i + 1) + " (" + formatWon(rw) + ")");
        const pSrc = savedTodoPhotos[i] || (i === 0 ? legacyPhoto : null);
        const safeTitle = escapeHtml(dateStr + " " + name + " - " + taskName);

        html += "<div class='admin-todo-photo-card'>";
        html += "<div class='admin-todo-photo-label'>" + escapeHtml(taskName) + "</div>";
        if (pSrc) {
          html += "<img src='" + pSrc + "' onclick=\"openAdminImg('" + safeTitle + "','" + pSrc + "')\" style='width:100%; height:96px; object-fit:cover; border-radius:8px; cursor:pointer;' />";
        } else {
          html += "<div style='height:96px; background:#ffffff; border:1px dashed #ddd6fe; border-radius:8px; display:flex; align-items:center; justify-content:center; font-size:11px; color:#94a3b8;'>미등록</div>";
        }
        html += "</div>";
      }
      html += "</div>";
    }

    html += "</div></div>";
  }
  document.getElementById("adminList").innerHTML = html;
};

window.openAdminImg = function(title, src) {
  document.getElementById("popTitle").textContent = title;
  document.getElementById("popBody").innerHTML = "<img src='" + src + "' style='max-width:100%; max-height:70vh; object-fit:contain;' />";
  document.getElementById("popModal").style.display = "flex";
};

window.fbDelOne = async function(dateStr, name) {
  if (!confirm(dateStr + " " + name + " 사진을 삭제할까요?")) return;
  await deleteDoc(doc(db, "morning_missions", dateStr + "_" + name));
  await window.fbLoadAdmin();
};

window.fbDeleteDate = async function() {
  const dateStr = document.getElementById("adminDate").value;
  if (!dateStr || !confirm(dateStr + " 날짜 사진을 모두 삭제할까요?")) return;
  for (const name of KIDS) await deleteDoc(doc(db, "morning_missions", dateStr + "_" + name));
  await deleteDoc(doc(db, "allowance_settlements", dateStr));
  alert("삭제되었습니다.");
  await window.fbLoadAdmin();
};

window.fbLoadKidData();
