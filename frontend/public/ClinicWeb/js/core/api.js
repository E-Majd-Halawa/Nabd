"use strict";
/* ==========================================================
   api.js – جسر الوضع السحابي (PostgreSQL عبر nabd-backend)
   يُحمَّل بعد db.js وقبل seed.js.
   - يكتشف الخادم بمزامنة GET /api/health (المسار النسبي /api يعمل عبر LAN).
   - يخزّن جلسة JWT في sessionStorage (مثل جلسة ClinicWeb الحالية).
   - يملأ DB المحلية من REST عند تحميل الصفحة، ويحوّل الكتابات إلى REST
     للجداول المدعومة. لا توجد أي بيانات وهمية في وضع الخادم.
   ========================================================== */
const NabdAPI = (function () {
  const TOKEN_KEY = "clinic_api_token";
  const USER_KEY = "clinic_api_user";
  let serverMode = null;

  /* ---------- اكتشاف الوضع ---------- */
  function probe() {
    if (typeof location === "undefined" || location.protocol === "file:") return false;
    try {
      const x = new XMLHttpRequest();
      x.open("GET", "/api/health", false);
      x.send(null);
      if (x.status < 200 || x.status >= 300) { window.NabdServerDown.show(); return false; }
      const ct = x.getResponseHeader("Content-Type") || "";
      if (!/json/i.test(ct)) { window.NabdServerDown.show(); return false; }
      const body = x.responseText ? JSON.parse(x.responseText) : null;
      return !!body && body.ok === true;
    } catch (e) {
      window.NabdServerDown.show();
      return false;
    }
  }
  function isServer() {
    if (serverMode === null) serverMode = probe();
    return serverMode;
  }

  /* ---------- الجلسة ---------- */
  function readJSON(key) {
    try {
      return JSON.parse(sessionStorage.getItem(key));
    } catch (e) {
      return null;
    }
  }
  function writeJSON(key, value) {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* private mode */
    }
  }
  function clearSession() {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch (e) {
      /* ignore */
    }
  }
  function token() {
    try {
      const raw = sessionStorage.getItem(TOKEN_KEY);
      if (!raw) return "";
      // setSession stores the token via JSON.stringify, so a normal value is
      // quoted ("eyJ..."). Tolerate a raw value written by older builds.
      return raw.charAt(0) === '"' ? JSON.parse(raw) || "" : raw;
    } catch (e) {
      return "";
    }
  }
  function session() {
    const t = token();
    const u = readJSON(USER_KEY);
    return t && u ? u : null;
  }
  function decodeJwt(t) {
    try {
      const p = t.split(".")[1];
      const padded = p + "=".repeat((4 - (p.length % 4)) % 4);
      return JSON.parse(atob(padded.replace(/-/g, "+").replace(/_/g, "/")));
    } catch (e) {
      return {};
    }
  }
  function setSession(t, user) {
    const payload = decodeJwt(t);
    const u = {
      id: user && user.id != null ? user.id : payload.sub,
      username: (user && user.username) || "",
      fullName: (user && (user.fullName || user.username)) || "",
      role: (user && user.role) || payload.role,
      doctorId:
        user && user.doctorId != null
          ? user.doctorId
          : payload.did != null
            ? payload.did
            : null,
    };
    writeJSON(TOKEN_KEY, t);
    writeJSON(USER_KEY, u);
    return u;
  }

  /* ---------- طلبات متزامنة (تحافظ على منطق الصفحات الحالي) ---------- */
  function raw(method, path, body, withAuth) {
    try {
      const x = new XMLHttpRequest();
      x.open(method, path, false);
      if (body !== undefined && body !== null)
        x.setRequestHeader("Content-Type", "application/json");
      const t = token();
      if (withAuth !== false && t) x.setRequestHeader("Authorization", "Bearer " + t);
      x.send(body === undefined || body === null ? null : JSON.stringify(body));
      let data = null;
      try {
        data = x.responseText ? JSON.parse(x.responseText) : null;
      } catch (e) {
        data = x.responseText;
      }
      return { status: x.status, data: data };
    } catch (e) {
      return { status: 0, data: null, error: e };
    }
  }
  function refresh() {
    const r = raw("POST", "/api/auth/refresh", null, false);
    if (r.status === 200 && r.data && r.data.token) {
      setSession(r.data.token, r.data.user);
      return true;
    }
    clearSession();
    return false;
  }
  // Expired/invalid session: drop the local copy and return to the login page
  // instead of leaving a page rendered from stale cache. Guarded so a 401 on
  // the login page itself cannot bounce in a loop.
  function handleUnauthorized() {
    clearSession();
    try {
      if (
        typeof location !== "undefined" &&
        !/login\.html(?:[?#]|$)/.test(location.pathname + location.search)
      )
        location.replace("login.html");
    } catch (e) {
      /* ignore */
    }
  }
  function request(method, path, body, allowRefresh) {
    let r = raw(method, path, body);
    if (r.status === 401 && allowRefresh !== false && token()) {
      if (refresh()) r = raw(method, path, body);
    }
    if (r.status === 401) handleUnauthorized();
    return r;
  }

  /* ---------- تسجيل الدخول / الخروج ---------- */
  function login(username, password) {
    return fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username: username, password: password }),
    })
      .then(function (res) {
        return res.json().then(function (data) {
          if (res.ok && data && data.token) {
            setSession(data.token, data.user);
            return { ok: true, user: session() };
          }
          return { ok: false, reason: "bad" };
        });
      })
      .catch(function () {
        return { ok: false, reason: "network" };
      });
  }
  function logout() {
    const t = token();
    clearSession();
    if (!t) return;
    try {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + t },
        credentials: "same-origin",
        keepalive: true,
      });
    } catch (e) {
      /* best effort */
    }
  }

  /* ---------- تحويل صفوف الخادم إلى شكل ClinicWeb ---------- */
  const mapClinic = (c) => ({ id: c.id, name: c.name, active: c.active !== false });
  const mapSpecialty = (s) => ({ id: s.id, name: s.name, nameEn: s.nameEn || "" });
  const mapDoctor = (d) => ({
    id: d.id,
    name: d.name,
    clinic: d.clinicId,
    specialty: d.specialtyId,
    active: d.active !== false,
    schedule: d.schedule || null,
    scheduleDays: d.schedule && Array.isArray(d.schedule.days) ? d.schedule.days.join(",") : "",
    scheduleOpen: d.schedule && d.schedule.open != null ? d.schedule.open : "",
    scheduleClose: d.schedule && d.schedule.close != null ? d.schedule.close : "",
    scheduleSlot: d.schedule && d.schedule.slotMinutes != null ? d.schedule.slotMinutes : "",
  });
  const mapPatient = (p) => ({
    id: p.id,
    name: p.name,
    // Booking stores the mobile number in `phone`; the legacy UI reads `mobile`.
    mobile: p.mobile || p.phone || "",
    tel: p.phone || p.mobile || "",
    birth: p.birth || "",
    gender: p.gender || "",
    address: p.address || "",
    nationalId: p.nationalId || "",
    allergies: p.allergies || "",
    // Registration date is not a backend column; use the created timestamp.
    date: p.createdAt ? String(p.createdAt).slice(0, 10) : "",
    nat: null,
    note: "",
    chronic: "",
    friend: "",
    friendTel: "",
    img: "",
    regStatus: p.regStatus || "complete",
  });
  const mapAppointment = (a) => ({
    id: a.id,
    patient: a.patientId,
    doctor: a.doctorId,
    date: a.date,
    time: a.time,
    status: a.status,
    source: a.source === "online" ? "online" : "reception",
    bookingRef: a.bookingRef || "",
    arrivedAt: a.arrivedAt || null,
    version: a.version,
    active: a.active !== false,
    noShowAt: (a.meta && a.meta.noShowAt) || null,
    autoNoShow: !!(a.meta && a.meta.autoNoShow),
    callAt: (a.meta && a.meta.callAt) || null,
    callResult: (a.meta && a.meta.callResult) || "",
    callNote: (a.meta && a.meta.callNote) || "",
    callBy: (a.meta && a.meta.callBy) || "",
    callTries: (a.meta && a.meta.callTries) || 0,
    rebooked: (a.meta && a.meta.rebooked) || null,
    fromWait: (a.meta && a.meta.fromWait) || null,
  });
  // Server users carry no full name column and never a password (write-only).
  const mapUser = (u) => ({
    id: u.id,
    name: u.username,
    fullName: u.username,
    password: "",
    role: u.role,
    doctorId: u.doctorId == null ? "" : u.doctorId,
    active: u.isActive !== false,
  });

  /* زيارة واحدة من الخادم */
  const mapVisit = (v) => ({
    id: v.id,
    appt: v.apptId != null ? String(v.apptId) : "",
    patient: v.patientId != null ? String(v.patientId) : "",
    doctor: v.doctorId != null ? String(v.doctorId) : "",
    date: v.date || "",
    started: v.startedAt != null ? String(v.startedAt).slice(0, 16) : "",
    ended: v.finishedAt != null ? String(v.finishedAt).slice(0, 16) : "",
    status: v.status || "جارٍ",
    version: v.version ?? 1,
    complaint: v.complaint || "",
    history: v.history || "",
    diagnosis: v.diagnosis || "",
    vitals: v.vitals && typeof v.vitals === "object" && !Array.isArray(v.vitals) ? v.vitals : {},
    notes: v.clinicalNotes || v.notes || "",
    followUp: v.followUp || "",
    followNotified: (v.meta && v.meta.followNotified) || null,
    followSkip: (v.meta && v.meta.followSkip) || null,
    followBooked: (v.meta && v.meta.followBooked) || null,
  });

  function uiLang() {
    return typeof window !== "undefined" && window.LANG === "en" ? "en" : "ar";
  }
  function pick(pair) {
    if (!pair) return "";
    return pair[uiLang()] || pair.ar || "";
  }

  // Bilingual visit errors kept local to avoid depending on the incomplete i18n dictionary.
  const VISIT_ERRORS = {
    visit_exists: { ar: "يوجد كشف مسجل لهذا الموعد بالفعل", en: "A visit already exists for this appointment" },
    visit_not_found: { ar: "الزيارة غير موجودة، أعد التحميل", en: "Visit not found; reload the page" },
    user_not_found: { ar: "المستخدم غير موجود (ربما حُذف)، أعد تحميل الصفحة", en: "User not found (maybe deleted); reload the page" },
    visit_service_not_configured: { ar: "خدمة الزيارات غير مهيأة في الإعدادات", en: "Visit service is not configured" },
    stale: { ar: "تغيّر السجل على الخادم، أُعيد تحميل البيانات — حاول مرة أخرى", en: "The record changed on the server; data reloaded — try again" },
    forbidden: { ar: "ليس لديك صلاحية لهذا الإجراء", en: "You do not have permission to do this" },
    validation_failed: { ar: "بيانات غير صالحة، تحقق من الحقول", en: "Invalid data; check the fields" },
    session_expired: { ar: "انتهت الجلسة، أعد تسجيل الدخول", en: "Session expired; sign in again" },
    not_found: { ar: "السجل غير موجود على الخادم", en: "Record not found on the server" },
    conflict: { ar: "تعارض في البيانات، أعد المحاولة", en: "Data conflict; try again" },
    save_failed: { ar: "تعذّر الحفظ في قاعدة البيانات", en: "Could not save to the database" },
    network: { ar: "تعذّر الاتصال بالخادم", en: "Could not reach the server" },
    unknown: { ar: "حدث خطأ غير متوقع", en: "An unexpected error occurred" },
  };

  function visitErrorText(r) {
    const res = r || {};
    const code = res.data && res.data.code;
    if (res.status === 401) return pick(VISIT_ERRORS.session_expired);
    if (res.status === 403) return pick(VISIT_ERRORS.forbidden);
    if (res.status === 404) return pick(VISIT_ERRORS[code] || VISIT_ERRORS.not_found);
    if (res.status === 409) return pick(VISIT_ERRORS[code] || VISIT_ERRORS.conflict);
    if (res.status === 400) return pick(VISIT_ERRORS.validation_failed);
    if (res.status === 0 || res.error) return pick(VISIT_ERRORS.network);
    if (code && VISIT_ERRORS[code]) return pick(VISIT_ERRORS[code]);
    return pick(VISIT_ERRORS.save_failed);
  }

  const VISIT_PAGE_LIMIT = 500;
  function showVisitTruncationWarning(total, shown) {
    if (typeof document === "undefined") return;
    const text = pick({
      ar: "يتم عرض " + shown + " من أصل " + total + " زيارة — بعض الزيارات غير محمّلة.",
      en: "Showing " + shown + " of " + total + " visits — some visits are not loaded.",
    });
    const render = function () {
      if (!document.body) return;
      let el = document.getElementById("visitTruncBanner");
      if (!el) {
        el = document.createElement("div");
        el.id = "visitTruncBanner";
        el.setAttribute("role", "alert");
        el.style.cssText = "position:fixed;inset-inline:12px;bottom:12px;z-index:9999;padding:10px 14px;border-radius:8px;background:#92400e;color:#fff;font-size:13px;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.25)";
        document.body.appendChild(el);
      }
      el.textContent = text;
      el.hidden = false;
    };
    if (document.body) render();
    else document.addEventListener("DOMContentLoaded", render, { once: true });
  }
  function hideVisitTruncationWarning() {
    if (typeof document === "undefined") return;
    const el = document.getElementById("visitTruncBanner");
    if (el) el.hidden = true;
  }
  function loadVisits() {
    const r = request("GET", "/api/visits?limit=" + VISIT_PAGE_LIMIT);
    if (r.status !== 200 || !r.data || !Array.isArray(r.data.items)) return null;
    const rows = r.data.items.map(mapVisit);
    const total = Number(r.data.total);
    if (Number.isFinite(total) && total > rows.length) showVisitTruncationWarning(total, rows.length);
    else hideVisitTruncationWarning();
    return rows;
  }
  function visitForAppointment(apptId) {
    const r = request("GET", "/api/visits?apptId=" + encodeURIComponent(apptId) + "&limit=1");
    if (r.status === 200 && r.data && Array.isArray(r.data.items) && r.data.items[0]) {
      return { visit: mapVisit(r.data.items[0]), response: r };
    }
    return { visit: null, response: r };
  }

  function loadList(path, mapper) {
    const r = request("GET", path);
    if (r.status === 200 && Array.isArray(r.data)) return r.data.map(mapper);
    return null;
  }
  function loadPaged(path, key, mapper) {
    const all = [];
    let next = path;
    let guard = 0;
    while (next && guard++ < 25) {
      const r = request("GET", next);
      if (r.status !== 200 || !r.data) return all.length ? all.map(mapper) : null;
      (r.data.items || []).forEach((row) => all.push(row));
      next = r.data.nextCursor
        ? path + (path.indexOf("?") === -1 ? "?" : "&") + "cursor=" + encodeURIComponent(r.data.nextCursor)
        : null;
    }
    return all.map(mapper);
  }
  // Roles like reception do not receive `patients.regStatus` from the API
  // projection. Derive it from the server's own filter so the "pending
  // registration" tab still reflects PostgreSQL instead of guessing.
  function incompleteOnlinePatientIds() {
    const ids = new Set();
    const base = "/api/appointments?limit=500&source=online&regStatus=incomplete";
    let next = base;
    let guard = 0;
    while (next && guard++ < 25) {
      const r = request("GET", next);
      if (r.status !== 200 || !r.data) break;
      (r.data.items || []).forEach((a) => {
        if (a && a.patientId != null) ids.add(String(a.patientId));
      });
      next = r.data.nextCursor
        ? base + "&cursor=" + encodeURIComponent(r.data.nextCursor)
        : null;
    }
    return ids;
  }
  function loadPatients() {
    const incomplete = incompleteOnlinePatientIds();
    const all = [];
    let offset = 0;
    let guard = 0;
    while (guard++ < 25) {
      const r = request("GET", "/api/patients?limit=500&offset=" + offset);
      if (r.status !== 200 || !r.data || !Array.isArray(r.data.items)) break;
      r.data.items.forEach((row) => all.push(row));
      offset += r.data.items.length;
      if (!r.data.items.length || offset >= Number(r.data.total || 0)) break;
    }
    return all.map((p) => {
      const row = mapPatient(p);
      // Trust the server field when present (admin); otherwise use the filter.
      row.regStatus = p.regStatus || (incomplete.has(String(p.id)) ? "incomplete" : "complete");
      return row;
    });
  }

  // Hydration is gated by the same role permissions the UI uses, so roles that
  // cannot open appointments/visits never fire 403 requests on every page load.
  function canHydrate(perm) {
    try {
      if (typeof can === "function") return can(perm);
    } catch (e) {
      /* auth.js may not be loaded yet during initial hydrateAll */
    }
    const s = session();
    if (!s) return false;
    if (s.role === "admin") return true;
    const perms = typeof PERMS !== "undefined" ? PERMS[s.role] : null;
    if (!Array.isArray(perms)) return false;
    return perms.indexOf("*") !== -1 || perms.indexOf(perm) !== -1;
  }

  /* ---------- D2/D3: جداول اللوحة المالية/المخزون/السريرية ---------- */
  const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));
  const dateKeyOf = (iso) => (iso ? String(iso).slice(0, 10) : "");
  const mapInvoice = (i) => ({
    id: i.id,
    date: i.createdAt ? String(i.createdAt).slice(0, 16).replace("T", " ") : "",
    dateKey: dateKeyOf(i.createdAt),
    user: i.userId,
    type: i.type || "نقد",
    situation: i.situation || "مفتوحة",
    patient: i.patientId,
    doctor: i.doctorId,
    clinic: i.clinicId,
    visit: i.visitId,
    appt: i.apptId,
    pre: i.isPre === true,
    auto: i.isAuto === true,
    sum: num(i.sum ?? i.total),
    discount: num(i.discount),
    paid: num(i.paid),
    returned: num(i.returned ?? i.refunded),
    returns: i.returns || [],
    net: num(i.remaining ?? i.net),
    payAsk: i.payAsk || null,
    version: i.version,
    items: (i.items || []).map((l) => ({
      name: l.name || l.description || "",
      price: num(l.price),
      qty: num(l.qty) || 1,
      sum: num(l.sum ?? l.total),
      src: l.src || undefined,
    })),
  });
  const stampOf = (r) => ({
    date: r.createdAt ? String(r.createdAt).slice(0, 16).replace("T", " ") : "",
    dateKey: dateKeyOf(r.createdAt),
    user: r.userId,
    userName: r.userName || "",
    closeId: r.closeId ?? null,
  });
  const mapPayment = (p) =>
    Object.assign(
      {
        id: p.id,
        invoice: p.invoiceId,
        patient: p.patientId,
        amount: num(p.amount),
        method: p.method || "نقد",
        note: p.note || "",
        auto: p.isAuto === true,
        void: p.isVoid === true,
        voidReason: p.voidReason || "",
        voidBy: p.voidBy,
        voidAt: p.voidAt || null,
      },
      stampOf(p),
    );
  const mapRefund = (r) =>
    Object.assign(
      {
        id: r.id,
        invoice: r.invoiceId,
        patient: r.patientId,
        amount: num(r.amount),
        value: num(r.value),
        lines: r.lines || [],
        method: r.method || "نقد",
        reason: r.reason || "",
        auto: r.isAuto === true,
      },
      stampOf(r),
    );
  const mapExpense = (e) =>
    Object.assign(
      {
        id: e.id,
        category: e.category,
        desc: e.desc,
        amount: num(e.amount),
        method: e.method || "نقد",
        ref: e.ref || "",
        void: e.isVoid === true,
        voidReason: e.voidReason || "",
        voidBy: e.voidBy,
        voidAt: e.voidAt || null,
      },
      stampOf(e),
    );
  const mapCashClose = (c) => ({
    id: c.id,
    opening: num(c.opening),
    cashIn: num(c.cashIn),
    cashRefunds: num(c.cashRefunds),
    cashExpenses: num(c.cashExpenses),
    expected: num(c.expected),
    counted: num(c.counted),
    diff: num(c.diff),
    deposit: num(c.deposit),
    carry: num(c.carry),
    other: c.other || {},
    nIn: num(c.nIn),
    nRef: num(c.nRef),
    nExp: num(c.nExp),
    collected: num(c.collected),
    refunded: num(c.refunded),
    spent: num(c.spent),
    net: num(c.net),
    note: c.note || "",
    from: c.from || c.fromDate || "",
    to: c.to || c.toDate || "",
    date: c.createdAt ? String(c.createdAt).slice(0, 16).replace("T", " ") : "",
    dateKey: dateKeyOf(c.createdAt),
    user: c.userId,
    userName: c.userName || "",
  });
  const mapMedicine = (m) => ({
    id: m.id,
    name: m.name,
    generic: m.generic || m.name,
    form: m.form || "",
    strength: m.strength || "",
    barcode: m.barcode || "",
    qty: num(m.qty ?? m.stock),
    expiry: m.expiry || "",
    expiredQty: num(m.expiredQty),
    batched: true,
    min: num(m.minStock ?? m.min),
    price: num(m.price),
    keys: m.allergyKeys || m.keys || "",
    active: m.active !== false,
  });
  const mapMedBatch = (b) => ({
    id: b.id,
    med: b.medicineId ?? b.med,
    lot: b.lot,
    expiry: b.expiry,
    qty: num(b.qty),
    received: b.received || b.createdAt || "",
    note: b.note || "",
  });
  const mapStockLog = (r) => ({
    id: r.id,
    date: r.created_at || r.createdAt || "",
    med: r.medicine_id ?? r.medicineId,
    name: r.medicine_name || r.name || "",
    delta: num(r.qty),
    reason: r.reason || r.kind || "",
    user: r.user_name || "",
  });
  const mapSupplier = (s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone || "",
    address: s.address || "",
    note: s.note || "",
    active: s.active !== false,
  });
  const mapSupply = (s) => ({
    id: s.id,
    name: s.name,
    category: s.category || "",
    unit: s.unit || "",
    qty: num(s.stock ?? s.qty),
    min: num(s.minStock ?? s.min),
    cost: num(s.cost),
    supplier: s.supplierId ?? "",
    active: s.active !== false,
  });
  const mapSupplyLog = (r) => ({
    id: r.id,
    date: r.created_at || r.createdAt || "",
    item: r.supply_id ?? r.supplyId,
    name: r.supply_name || r.name || "",
    delta: num(r.qty),
    reason: r.reason || r.kind || "",
    user: r.user_name || "",
  });
  const mapPurchase = (p) => ({
    id: p.id,
    date: p.date,
    supplier: p.supplierId,
    invoiceNo: p.invoiceNo || "",
    status: p.status === "draft" ? "ordered" : p.status,
    lines: (p.lines || []).map((l) => ({
      item: l.supplyId ?? l.item,
      name: l.name || "",
      qty: num(l.qty),
      cost: num(l.cost),
      sum: Math.round(num(l.qty) * num(l.cost) * 100) / 100,
    })),
    total: num(p.total),
    paid: num(p.paid),
    note: p.note || "",
    receivedAt: p.receivedAt || null,
    payments: (p.payments || []).map((x) => ({ date: x.date || x.createdAt, amount: num(x.amount), user: x.user || "" })),
    version: p.version,
  });
  const mapRx = (r) => ({
    id: r.id,
    visit: r.visitId,
    patient: r.patientId,
    doctor: r.doctorId,
    date: r.date,
    created: r.createdAt,
    status: r.status,
    payNotified: r.payNotified === true,
    dispensedBy: r.dispensedBy || "",
    dispensedAt: r.dispensedAt || null,
    version: r.version,
    items: (r.items || []).map((it) => ({
      med: it.medicineId ?? it.med,
      name: it.name,
      strength: it.strength || "",
      form: it.form || "",
      price: num(it.price),
      units: num(it.units) || 1,
      freq: num(it.freq) || 1,
      days: num(it.days) || 1,
      qty: num(it.qty),
      note: it.note || "",
      dispensed: num(it.dispensed),
      lots: (it.batches || []).map((b) => ({ batch: b.batchId, lot: b.lot, qty: b.qty })),
    })),
  });
  const mapLabReq = (r) => ({
    id: r.id,
    visit: r.visitId,
    patient: r.patientId,
    doctor: r.doctorId,
    date: r.date,
    created: r.createdAt,
    status: r.status === "ملغى" ? "ملغي" : r.status,
    priority: r.priority || "عادي",
    clinical: r.clinical || "",
    seen: r.seen === true,
    receivedAt: r.receivedAt || null,
    payWarn: r.payWarn || undefined,
    doneAt: r.doneAt || null,
    doneBy: r.doneBy || "",
    version: r.version,
    items: (r.items || []).map((it) => ({
      test: it.testId ?? it.test,
      name: it.name,
      unit: it.unit || "",
      low: it.low ?? "",
      high: it.high ?? "",
      kind: it.kind === "number" ? "num" : it.kind || "num",
      price: num(it.price),
      result: it.result || "",
      flag: it.flag || "",
    })),
  });
  const mapLabTest = (t) => ({
    id: t.id,
    name: t.name,
    category: t.category || "",
    kind: t.kind === "number" ? "num" : t.kind || "num",
    unit: t.unit || "",
    low: t.low === null || t.low === undefined ? "" : num(t.low),
    high: t.high === null || t.high === undefined ? "" : num(t.high),
    price: num(t.price),
    active: t.active !== false,
  });
  const mapService = (s) => ({
    id: s.id,
    name: s.name,
    price: num(s.price),
    active: s.active !== false,
    showOnSite: s.showOnSite === true,
    specialty: s.specialtyId ?? "",
    nameEn: s.nameEn || "",
    icon: s.icon || "",
    desc: s.desc || "",
    descEn: s.descEn || "",
  });
  const mapNationality = (n) => ({ id: n.id, name: n.name });
  const WL_STATUS = { waiting: "منتظر", notified: "منتظر", booked: "تم الحجز", cancelled: "ملغي" };
  const mapWaitlist = (w) => ({
    id: w.id,
    patient: w.patientId,
    doctor: w.doctorId ?? "",
    specialty: w.specialtyId ?? "",
    from: w.dateFrom,
    to: w.dateTo,
    pref: w.pref || w.period || "",
    note: w.note || "",
    urgent: w.urgent === true,
    status: WL_STATUS[w.status] || w.status,
    bookedAppt: w.bookedApptId || null,
    created: w.createdAt,
  });
  const mapNotif = (n) => ({
    id: n.id,
    date: n.createdAt,
    readBy: n.readBy || [],
    to: n.targetUserId ? "" : n.targetRole || "",
    user: n.targetUserId || null,
    type: (n.payload && n.payload.panelType) || n.type || "info",
    text: (n.payload && n.payload.text) || "",
    link: (n.payload && n.payload.link) || "",
  });
  const mapDocTask = (t) => ({
    id: t.id,
    doctor: t.doctorId,
    title: t.title,
    note: t.note || "",
    due: t.due || "",
    priority: t.priority || "عادي",
    patient: t.patientId ?? "",
    done: t.done === true,
    doneAt: t.doneAt || null,
    created: t.createdAt,
  });
  const mapDocNote = (n) => ({
    id: n.id,
    doctor: n.doctorId,
    title: n.title || "",
    body: n.text || "",
    color: n.color || "",
    pinned: n.pinned === true,
    patient: n.patientId ?? "",
    created: n.createdAt,
    updated: n.updatedAt || n.createdAt,
  });
  const DOC_KIND = { sick_leave: "sick", certificate: "cert", referral: "referral" };
  const mapDoc = (d) =>
    Object.assign(
      {
        id: d.id,
        type: DOC_KIND[d.kind] || d.kind,
        visit: d.visitId,
        patient: d.patientId,
        doctor: d.doctorId,
        date: dateKeyOf(d.issuedAt),
        created: d.issuedAt,
        status: d.voidedAt ? "ملغى" : "صادر",
        cancelledAt: d.voidedAt || null,
        number: d.number,
      },
      d.data || {},
    );
  const mapTemplate = (kind) => (t) =>
    Object.assign({ id: t.id, doctor: t.shared ? null : t.ownerDoctorId, name: t.name }, t.data || {});

  // table -> [endpoint, mapper, frontend perms that may hydrate it]
  const PANEL_TABLES = {
    invoices: ["/api/invoices", mapInvoice, ["invoices", "cash", "visit"]],
    payments: ["/api/payments", mapPayment, ["cash", "invoices"]],
    refunds: ["/api/refunds", mapRefund, ["cash", "invoices"]],
    expenses: ["/api/expenses", mapExpense, ["cash"]],
    cashcloses: ["/api/cash-closes", mapCashClose, ["cash"]],
    medicines: ["/api/medicines?limit=200", null, ["medicines", "visit", "rx", "templates"]],
    medbatches: ["/api/medbatches", mapMedBatch, ["medicines", "rx"]],
    stocklog: ["/api/stocklog", mapStockLog, ["medicines"]],
    suppliers: ["/api/suppliers", mapSupplier, ["supplies"]],
    supplies: ["/api/supplies", mapSupply, ["supplies"]],
    supplylog: ["/api/supplylog", mapSupplyLog, ["supplies"]],
    purchases: ["/api/purchases", mapPurchase, ["supplies"]],
    rx: ["/api/rx/panel", mapRx, ["rx", "visit", "invoices", "cash"]],
    labreqs: ["/api/lab/panel", mapLabReq, ["lab", "visit", "invoices", "cash"]],
    labtests: ["/api/lab/tests?limit=200", null, ["labtests", "visit", "lab"]],
    services: ["/api/catalog/services", mapService, ["manage", "invoices", "visit", "cash"]],
    nationalities: ["/api/catalog/nationalities", mapNationality, ["manage", "patients"]],
    waitlist: ["/api/waitlist", mapWaitlist, ["appointments"]],
    notifs: ["/api/notifications?limit=200", null, ["dashboard", "account"]],
    doctasks: ["/api/me/tasks", mapDocTask, ["tasks", "myday"]],
    docnotes: ["/api/me/notes", mapDocNote, ["tasks"]],
    docs: ["/api/documents", mapDoc, ["doc.print", "visit"]],
    dxtemplates: ["/api/templates?kind=dx", mapTemplate("dx"), ["templates", "visit"]],
    rxtemplates: ["/api/templates?kind=rx", mapTemplate("rx"), ["templates", "visit"]],
    rxfavs: ["/api/templates?kind=fav", mapTemplate("fav"), ["visit", "templates"]],
  };
  function canAny(perms) {
    return (perms || []).some((p) => canHydrate(p));
  }
  function loadPanel(table) {
    const cfg = PANEL_TABLES[table];
    if (!cfg) return null;
    const r = request("GET", cfg[0]);
    if (r.status !== 200 || !r.data) return null;
    if (table === "medicines") return (r.data.items || []).map(mapMedicine);
    if (table === "labtests") return (r.data.items || r.data || []).map(mapLabTest);
    if (table === "notifs") return (r.data.items || []).map(mapNotif).reverse();
    if (!Array.isArray(r.data)) return null;
    return r.data.map(cfg[1]);
  }

  function hydrateTable(table) {
    if (!isServer() || !session()) return false;
    let rows = null;
    if (table === "clinics") rows = loadList("/api/catalog/clinics", mapClinic);
    else if (table === "specialties") rows = loadList("/api/catalog/specialties", mapSpecialty);
    else if (table === "doctors") rows = loadList("/api/catalog/doctors", mapDoctor);
    else if (table === "patients") rows = loadPatients();
    else if (table === "appointments" && canHydrate("appointments"))
      rows = loadPaged("/api/appointments?limit=500", "items", mapAppointment);
    else if (table === "visits" && (canHydrate("visit") || canHydrate("queue"))) rows = loadVisits();
    // `manage` is admin-only; other roles get 403 and keep their local cache.
    else if (table === "users" && session() && session().role === "admin")
      rows = loadList("/api/catalog/users", mapUser);
    else if (PANEL_TABLES[table] && canAny(PANEL_TABLES[table][2])) rows = loadPanel(table);
    if (rows) {
      try {
        _set(table, rows); // bypass DB.set override below, which re-hydrates (infinite recursion)
      } catch (e) {
        // localStorage may be full or disabled; never break the page.
        return false;
      }
    }
    return !!rows;
  }
  function hydrateAll() {
    [
      "clinics", "specialties", "doctors", "patients", "appointments", "visits",
      "invoices", "payments", "refunds", "expenses", "cashcloses",
      "medicines", "medbatches", "stocklog", "suppliers", "supplies", "supplylog", "purchases",
      "rx", "labreqs", "labtests", "services", "nationalities", "waitlist", "notifs",
      "doctasks", "docnotes", "docs", "dxtemplates", "rxtemplates", "rxfavs",
    ].forEach(hydrateTable);
    if (session() && session().role === "admin") hydrateTable("users");
  }

  /* ---------- الكتابة إلى الخادم ---------- */
  const WRITE_TABLES = { clinics: true, doctors: true, appointments: true, patients: true, specialties: true, users: true };

  function apiBody(table, obj) {
    if (table === "clinics") return { name: obj.name, active: obj.active !== false };
    if (table === "doctors")
      return {
        name: obj.name,
        clinicId: obj.clinic === "" || obj.clinic == null ? null : Number(obj.clinic),
        specialtyId: obj.specialty === "" || obj.specialty == null ? null : Number(obj.specialty),
        active: obj.active !== false,
        schedule: (() => {
          const days = String(obj.scheduleDays || "")
            .split(/[،,\s]+/)
            .map((x) => Number(x))
            .filter((x) => Number.isInteger(x) && x >= 0 && x <= 6);
          const open = obj.scheduleOpen === "" || obj.scheduleOpen == null ? null : Number(obj.scheduleOpen);
          const close = obj.scheduleClose === "" || obj.scheduleClose == null ? null : Number(obj.scheduleClose);
          const slot = obj.scheduleSlot === "" || obj.scheduleSlot == null ? null : Number(obj.scheduleSlot);
          if (!days.length && open == null && close == null && slot == null) return obj.schedule || null;
          const out = {};
          if (days.length) out.days = [...new Set(days)];
          if (open != null) out.open = open;
          if (close != null) out.close = close;
          if (slot != null) out.slotMinutes = slot;
          return out;
        })(),
      };
    if (table === "patients")
      return {
        name: obj.name,
        phone: obj.tel || "",
        mobile: obj.mobile || "",
        birth: obj.birth || null,
        gender: obj.gender || null,
        address: obj.address || "",
        allergies: obj.allergies || "",
        nationalId: obj.nationalId || null,
      };
    if (table === "specialties")
      return { name: obj.name, nameEn: obj.nameEn || "" };
    if (table === "users")
      return {
        username: obj.name || obj.username,
        // Blank on edit = keep the current password (the API ignores it).
        password: obj.password ? obj.password : undefined,
        role: obj.role,
        isActive: obj.active !== false,
        // The API requires a numeric doctor id for doctor accounts and a
        // cleared link (null) for every other role.
        doctorId:
          obj.role === "doctor" && obj.doctorId !== "" && obj.doctorId != null
            ? String(obj.doctorId)
            : null,
      };
    return {
      doctorId: Number(obj.doctor),
      patientId: obj.patient === "" || obj.patient == null ? null : Number(obj.patient),
      date: obj.date,
      time: obj.time,
    };
  }
  function endpoint(table, id) {
    if (table === "appointments") return "/api/appointments" + (id == null ? "" : "/" + id);
    if (table === "patients") return "/api/patients" + (id == null ? "" : "/" + id);
    return "/api/catalog/" + table + (id == null ? "" : "/" + id);
  }
  function errorText(r) {
    if (r.status === 401) return "انتهت الجلسة، أعد تسجيل الدخول";
    if (r.status === 403) return "ليس لديك صلاحية لهذا الإجراء";
    if (r.status === 404) {
      const code = r.data && r.data.code;
      if (code === "user_not_found") return "المستخدم غير موجود (ربما حُذف)، أعد تحميل الصفحة";
      return "السجل غير موجود على الخادم";
    }
    if (r.status === 400) {
      const code = r.data && r.data.code;
      if (code === "invalid_doctor_ref") return "الطبيب المرتبط غير موجود، اختر طبيباً من القائمة";
      if (code === "validation_failed") return "بيانات غير صالحة: تحقق من اسم المستخدم وكلمة المرور والدور";
    }
    if (r.status === 409) {
      const code = r.data && r.data.code;
      if (code === "slot_taken" || code === "stale")
        return "تعارض: الوقت محجوز أو تغيّر السجل، أعد المحاولة";
      if (code === "duplicate_patient") return "مريض مكرر: نفس الاسم/الجوال موجود مسبقاً";
      if (code === "duplicate_username") return "اسم المستخدم مستخدم بالفعل";
      return "تعارض في البيانات، أعد المحاولة";
    }
    if (r.data && typeof r.data.message === "string") return r.data.message;
    return "تعذّر الحفظ في قاعدة البيانات";
  }
  function fail(table, r) {
    hydrateTable(table);
    const err = new Error(errorText(r));
    err.nabd = r;
    if (typeof toast === "function") toast(errorText(r), "err", { ms: 6000 });
    throw err;
  }

  const _insert = DB.insert.bind(DB);
  const _update = DB.update.bind(DB);
  const _remove = DB.remove.bind(DB);
  const _set = DB.set.bind(DB);

  /* ---------- كتابة جداول اللوحة ---------- */
  function okRow(table, r) {
    if (r.status >= 200 && r.status < 300) {
      hydrateTable(table);
      return r.data;
    }
    fail(table, r);
  }
  // Undo-delete re-insert: reactivate the soft-deleted row instead of duplicating.
  function reactivate(table, obj, endpoint, body) {
    if (!obj || obj.id == null) return null;
    const existing = DB.find(table, obj.id);
    if (!existing || existing.active !== false) return null;
    const r = request("PATCH", endpoint + "/" + obj.id, body || { active: true });
    if (r.status >= 200 && r.status < 300) {
      hydrateTable(table);
      return existing;
    }
    return null;
  }
  const idemKey = () =>
    "panel-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);

  function panelInsert(table, obj) {
    let r;
    switch (table) {
      case "invoices": {
        const body = Object.assign({}, obj);
        delete body.id;
        r = request("POST", "/api/invoices", body);
        const data = okRow(table, r);
        const row = mapInvoice(data);
        obj.id = row.id;
        return row;
      }
      case "payments":
        r = request("POST", "/api/payments", obj);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      case "refunds":
        r = request("POST", "/api/refunds", obj);
        obj.id = okRow(table, r).id;
        hydrateTable("invoices");
        return DB.find(table, obj.id) || obj;
      case "expenses":
        r = request("POST", "/api/expenses", obj);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      case "cashcloses": {
        r = request("POST", "/api/cash-closes", {
          opening: obj.opening,
          counted: obj.counted,
          deposit: obj.deposit,
          note: obj.note,
          from: obj.from,
          to: obj.to,
        });
        const data = okRow(table, r);
        obj.id = data.id;
        ["payments", "refunds", "expenses"].forEach(hydrateTable);
        return DB.find(table, obj.id) || obj;
      }
      case "medicines": {
        const back = reactivate(table, obj, "/api/medicines");
        if (back) return back;
        const body = Object.assign({}, obj);
        delete body.id;
        delete body.qty;
        delete body.lot;
        delete body.expiry;
        r = request("POST", "/api/medicines", body);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "medbatches":
        r = request("POST", "/api/medbatches", obj);
        hydrateTable("medicines");
        okRow(table, r);
        return DB.get(table).filter((b) => String(b.med) === String(obj.med)).slice(-1)[0] || obj;
      case "stocklog":
        // The stock operation itself already wrote the movement; annotate its reason.
        r = request("POST", "/api/stocklog", obj);
        okRow(table, r);
        return obj;
      case "suppliers": {
        const back = reactivate(table, obj, "/api/suppliers");
        if (back) return back;
        const body = Object.assign({}, obj);
        delete body.id;
        r = request("POST", "/api/suppliers", body);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "supplies": {
        const back = reactivate(table, obj, "/api/supplies");
        if (back) return back;
        const body = Object.assign({}, obj);
        delete body.id;
        r = request("POST", "/api/supplies", body);
        obj.id = okRow(table, r).id;
        hydrateTable("supplylog");
        return DB.find(table, obj.id) || obj;
      }
      case "supplylog":
        r = request("POST", "/api/supplylog", obj);
        okRow(table, r);
        return obj;
      case "purchases": {
        r = request("POST", "/api/purchases", {
          supplierId: obj.supplier,
          date: obj.date,
          invoiceNo: obj.invoiceNo,
          note: obj.note,
          lines: (obj.lines || []).map((l) => ({ supplyId: l.item, qty: l.qty, cost: l.cost })),
        });
        const data = okRow(table, r);
        obj.id = data.id;
        if (num(obj.paid) > 0) {
          const pr = request("POST", "/api/purchases/" + obj.id + "/payments", { amount: num(obj.paid) });
          if (!(pr.status >= 200 && pr.status < 300)) fail(table, pr);
          hydrateTable(table);
        }
        return DB.find(table, obj.id) || obj;
      }
      case "rx": {
        r = request("POST", "/api/visits/" + obj.visit + "/rx", {
          items: (obj.items || []).map((it) => ({
            medicineId: it.med,
            units: it.units,
            freq: it.freq,
            days: it.days,
            note: it.note || "",
          })),
          // Panel UI already gated allergy/interaction before insert.
          confirmAllergy: true,
          confirmInteraction: true,
        });
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "labreqs": {
        r = request("POST", "/api/visits/" + obj.visit + "/lab", {
          priority: obj.priority,
          clinical: obj.clinical,
          tests: (obj.items || []).map((it) => ({ testId: it.test })),
        });
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "labtests": {
        const back = reactivate(table, obj, "/api/lab/tests");
        if (back) return back;
        const body = Object.assign({}, obj, { kind: obj.kind === "num" ? "number" : obj.kind });
        delete body.id;
        r = request("POST", "/api/lab/tests", body);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "services": {
        const back = reactivate(table, obj, "/api/catalog/services");
        if (back) return back;
        const body = Object.assign({}, obj);
        delete body.id;
        r = request("POST", "/api/catalog/services", body);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "nationalities": {
        const body = { name: obj.name };
        r = request("POST", "/api/catalog/nationalities", body);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "waitlist":
        r = request("POST", "/api/waitlist", obj);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      case "notifs":
        r = request("POST", "/api/notifications", obj);
        obj.id = okRow(table, r).id;
        return obj;
      case "doctasks":
        r = request("POST", "/api/me/tasks", obj);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      case "docnotes":
        r = request("POST", "/api/me/notes", obj);
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      case "docs": {
        const kind = { sick: "sick_leave", cert: "certificate", referral: "referral" }[obj.type] || obj.type;
        const data = Object.assign({}, obj);
        ["id", "type", "visit", "patient", "doctor", "date", "created", "status"].forEach((k) => delete data[k]);
        r = request("POST", "/api/visits/" + obj.visit + "/documents", { kind, data });
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      case "dxtemplates":
      case "rxtemplates":
      case "rxfavs": {
        const kind = table === "dxtemplates" ? "dx" : table === "rxtemplates" ? "rx" : "fav";
        const data = Object.assign({}, obj);
        delete data.id;
        delete data.doctor;
        delete data.name;
        r = request("POST", "/api/templates", {
          kind,
          name: obj.name,
          data,
          shared: obj.doctor === null || obj.doctor === undefined,
        });
        obj.id = okRow(table, r).id;
        return DB.find(table, obj.id) || obj;
      }
      default:
        return null;
    }
  }

  function panelUpdate(table, id, obj) {
    let r;
    const current = DB.find(table, id) || {};
    switch (table) {
      case "invoices":
        r = request("PATCH", "/api/invoices/" + id, obj);
        okRow(table, r);
        return true;
      case "payments":
        r = request("PATCH", "/api/payments/" + id, obj);
        okRow(table, r);
        hydrateTable("invoices");
        return true;
      case "refunds":
        r = request("PATCH", "/api/refunds/" + id, obj);
        okRow(table, r);
        return true;
      case "expenses":
        r = request("PATCH", "/api/expenses/" + id, obj);
        okRow(table, r);
        return true;
      case "cashcloses":
        r = request("PATCH", "/api/cash-closes/" + id, obj);
        okRow(table, r);
        return true;
      case "medicines": {
        const body = Object.assign({}, obj);
        delete body.qty;
        delete body.expiry;
        delete body.expiredQty;
        delete body.batched;
        if (!Object.keys(body).length) return true;
        r = request("PATCH", "/api/medicines/" + id, body);
        okRow(table, r);
        return true;
      }
      case "medbatches":
        r = request("PATCH", "/api/medbatches/" + id, obj);
        okRow(table, r);
        hydrateTable("medicines");
        hydrateTable("stocklog");
        return true;
      case "suppliers":
        r = request("PATCH", "/api/suppliers/" + id, obj);
        okRow(table, r);
        return true;
      case "supplies": {
        if (obj.qty !== undefined && obj.cost !== undefined && Object.keys(obj).length === 2) {
          // Purchase-receive sequence: the purchase receive endpoint applies
          // stock+cost atomically right after; applying here would double-count.
          return true;
        }
        if (obj.qty !== undefined && Object.keys(obj).length === 1) {
          r = request("POST", "/api/supplies/" + id + "/adjust", { qty: obj.qty });
          okRow(table, r);
          hydrateTable("supplylog");
          return true;
        }
        const body = Object.assign({}, obj);
        const qty = body.qty;
        delete body.qty;
        if (Object.keys(body).length) {
          r = request("PATCH", "/api/supplies/" + id, body);
          okRow(table, r);
        }
        if (qty !== undefined && num(qty) !== num(current.qty)) {
          r = request("POST", "/api/supplies/" + id + "/adjust", { qty });
          okRow(table, r);
          hydrateTable("supplylog");
        }
        return true;
      }
      case "purchases": {
        if (obj.status === "received") {
          r = request("POST", "/api/purchases/" + id + "/receive", {});
          okRow(table, r);
          hydrateTable("supplies");
          hydrateTable("supplylog");
          return true;
        }
        if (obj.status === "cancelled") {
          r = request("POST", "/api/purchases/" + id + "/cancel", {});
          okRow(table, r);
          return true;
        }
        if (obj.paid !== undefined) {
          const delta = Math.round((num(obj.paid) - num(current.paid)) * 100) / 100;
          if (delta > 0) {
            r = request("POST", "/api/purchases/" + id + "/payments", { amount: delta });
            okRow(table, r);
          }
          return true;
        }
        r = request("PATCH", "/api/purchases/" + id, obj);
        okRow(table, r);
        return true;
      }
      case "rx": {
        if (obj.status === "ملغاة") {
          r = request("POST", "/api/rx/" + id + "/cancel", {});
          okRow(table, r);
          hydrateTable("invoices");
          return true;
        }
        if (obj.items && (obj.status === "مصروفة" || obj.status === "مصروفة جزئياً")) {
          const before = {};
          (current.items || []).forEach((it) => (before[it.med] = num(it.dispensed)));
          const items = obj.items
            .map((it) => ({ medicineId: it.med, qty: num(it.dispensed) - (before[it.med] || 0) }))
            .filter((it) => it.qty > 0);
          if (items.length) {
            const x = new XMLHttpRequest();
            x.open("POST", "/api/rx/" + id + "/dispense", false);
            x.setRequestHeader("Content-Type", "application/json");
            x.setRequestHeader("Authorization", "Bearer " + token());
            x.setRequestHeader("Idempotency-Key", idemKey());
            x.send(JSON.stringify({ items, confirmAllergy: true }));
            let data = null;
            try {
              data = x.responseText ? JSON.parse(x.responseText) : null;
            } catch (e) {
              data = null;
            }
            r = { status: x.status, data };
            okRow(table, r);
            hydrateTable("medicines");
            hydrateTable("medbatches");
            hydrateTable("stocklog");
            hydrateTable("invoices");
          }
          return true;
        }
        r = request("PATCH", "/api/rx/" + id, obj);
        okRow(table, r);
        return true;
      }
      case "labreqs": {
        if (obj.status === "ملغي") {
          r = request("POST", "/api/lab/requests/" + id + "/cancel", {});
          okRow(table, r);
          hydrateTable("invoices");
          return true;
        }
        if (obj.status === "قيد التنفيذ" && current.status === "جديد") {
          r = request("POST", "/api/lab/requests/" + id + "/receive", {});
          okRow(table, r);
          if (obj.payWarn) {
            request("PATCH", "/api/lab/requests/" + id, { payWarn: obj.payWarn, receivedAt: obj.receivedAt });
            hydrateTable(table);
          }
          return true;
        }
        if (obj.items) {
          const items = obj.items.map((it) => ({ testId: it.test, result: it.result || "" }));
          r = request("PUT", "/api/lab/requests/" + id + "/results", { items, version: current.version });
          okRow(table, r);
          if (obj.status === "مكتمل") {
            const fresh = DB.find(table, id) || {};
            r = request("POST", "/api/lab/requests/" + id + "/approve", { version: fresh.version });
            okRow(table, r);
          }
          return true;
        }
        r = request("PATCH", "/api/lab/requests/" + id, obj);
        okRow(table, r);
        return true;
      }
      case "labtests": {
        const body = Object.assign({}, obj);
        if (body.kind) body.kind = body.kind === "num" ? "number" : body.kind;
        r = request("PATCH", "/api/lab/tests/" + id, body);
        okRow(table, r);
        return true;
      }
      case "services":
        r = request("PUT", "/api/catalog/services/" + id, obj);
        okRow(table, r);
        return true;
      case "nationalities":
        r = request("PUT", "/api/catalog/nationalities/" + id, obj);
        okRow(table, r);
        return true;
      case "waitlist":
        r = request("PATCH", "/api/waitlist/" + id, obj);
        okRow(table, r);
        return true;
      case "doctasks":
        r = request("PATCH", "/api/me/tasks/" + id, obj);
        okRow(table, r);
        return true;
      case "docnotes":
        r = request("PATCH", "/api/me/notes/" + id, obj);
        okRow(table, r);
        return true;
      case "docs":
        if (obj.status === "ملغى") {
          r = request("POST", "/api/documents/" + id + "/void", { reason: "ملغى من اللوحة" });
          okRow(table, r);
          return true;
        }
        return true;
      case "dxtemplates":
      case "rxtemplates":
      case "rxfavs": {
        const data = Object.assign({}, current, obj);
        delete data.id;
        delete data.doctor;
        const name = data.name;
        delete data.name;
        r = request("PATCH", "/api/templates/" + id, { name, data });
        okRow(table, r);
        return true;
      }
      case "visits":
        r = request("PATCH", "/api/visits/" + id, obj);
        okRow(table, r);
        return true;
      default:
        return false;
    }
  }

  function panelRemove(table, id) {
    let r;
    switch (table) {
      case "invoices":
        r = request("DELETE", "/api/invoices/" + id);
        break;
      case "payments":
        r = request("DELETE", "/api/payments/" + id);
        break;
      case "expenses":
        r = request("DELETE", "/api/expenses/" + id);
        break;
      case "medicines":
        r = request("DELETE", "/api/medicines/" + id);
        break;
      case "medbatches":
        r = request("DELETE", "/api/medbatches/" + id);
        break;
      case "suppliers":
        r = request("DELETE", "/api/suppliers/" + id);
        break;
      case "supplies":
        r = request("DELETE", "/api/supplies/" + id);
        break;
      case "labtests":
        r = request("DELETE", "/api/lab/tests/" + id);
        break;
      case "services":
        r = request("DELETE", "/api/catalog/services/" + id);
        break;
      case "nationalities":
        r = request("DELETE", "/api/catalog/nationalities/" + id);
        break;
      case "waitlist":
        r = request("DELETE", "/api/waitlist/" + id);
        break;
      case "doctasks":
        r = request("DELETE", "/api/me/tasks/" + id);
        break;
      case "docnotes":
        r = request("DELETE", "/api/me/notes/" + id);
        break;
      case "dxtemplates":
      case "rxtemplates":
      case "rxfavs":
        r = request("DELETE", "/api/templates/" + id);
        break;
      case "refunds":
      case "cashcloses":
      case "purchases":
      case "rx":
      case "labreqs":
      case "docs":
        // Ledger/clinical records are cancelled/voided, never hard-deleted.
        fail(table, { status: 409, data: { code: "immutable_record", message: "هذا السجل لا يُحذف — يُلغى أو يُعطَّل فقط" } });
        return true;
      default:
        return false;
    }
    okRow(table, r);
    return true;
  }

  // Whole-array writes in server mode: linked tables are server-owned.
  // Derived recomputes (refreshMedStock/takeFifo) are ignored because the
  // originating server operation already persisted stock; anything else
  // re-hydrates from the server instead of silently keeping local rows.
  DB.set = function (table, rows) {
    if (!isServer() || (!PANEL_TABLES[table] && table !== "visits" && table !== "appointments")) {
      return _set(table, rows);
    }
    if (table === "medicines" || table === "medbatches") return;
    hydrateTable(table);
  };

  DB.insert = function (table, obj) {
    if (isServer() && PANEL_TABLES[table]) {
      if (!session()) return fail(table, { status: 401, data: null });
      return panelInsert(table, obj);
    }
    if (!isServer() || !WRITE_TABLES[table]) return _insert(table, obj);
    if (!session()) return fail(table, { status: 401, data: null });
    const r = request("POST", endpoint(table), apiBody(table, obj));
    if (r.status >= 200 && r.status < 300 && r.data) {
      const row =
        table === "clinics"
          ? mapClinic(r.data)
          : table === "doctors"
            ? mapDoctor(r.data)
            : table === "patients"
              ? mapPatient(r.data)
              : table === "users"
                ? mapUser(r.data)
                : mapAppointment(r.data);
      hydrateTable(table);
      if (obj && row && row.id != null) obj.id = row.id;
      return row || obj;
    }
    fail(table, r);
  };

  DB.update = function (table, id, obj) {
    if (isServer() && (PANEL_TABLES[table] || table === "visits")) {
      if (!session()) return fail(table, { status: 401, data: null });
      panelUpdate(table, id, obj);
      return;
    }
    if (!isServer() || !WRITE_TABLES[table]) return _update(table, id, obj);
    if (!session()) return fail(table, { status: 401, data: null });
    const current = DB.find(table, id) || {};
    const merged = Object.assign({}, current, obj);
    let method = "PUT";
    let path = endpoint(table, id);
    let body = apiBody(table, merged);
    if (table === "appointments") {
      if (obj.status !== undefined && obj.date === undefined && obj.time === undefined) {
        method = "PATCH";
        path = "/api/appointments/" + id + "/status";
        body = { status: obj.status };
      } else if (obj.date !== undefined || obj.time !== undefined) {
        method = "PUT";
        path = "/api/appointments/" + id + "/reschedule";
        body = { date: merged.date, time: merged.time, version: current.version };
      } else {
        method = "PATCH";
        path = "/api/appointments/" + id + "/meta";
        body = obj;
      }
    }
    const r = request(method, path, body);
    if (r.status >= 200 && r.status < 300) {
      if (table === "appointments" && method === "PATCH" && path.endsWith("/status")) {
        const meta = Object.assign({}, obj);
        delete meta.status;
        if (Object.keys(meta).length) request("PATCH", "/api/appointments/" + id + "/meta", meta);
      }
      hydrateTable(table);
      return;
    }
    fail(table, r);
  };

  DB.remove = function (table, id) {
    if (isServer() && PANEL_TABLES[table]) {
      if (!session()) return fail(table, { status: 401, data: null });
      panelRemove(table, id);
      return;
    }
    if (!isServer() || !WRITE_TABLES[table]) return _remove(table, id);
    if (!session()) return fail(table, { status: 401, data: null });
    if (table === "appointments") {
      // The backend has no hard-delete route; cancelling is the supported action.
      return DB.update(table, id, { status: "ملغي" });
    }
    const r = request("DELETE", endpoint(table, id));
    if (r.status >= 200 && r.status < 300) {
      hydrateTable(table);
      return;
    }
    fail(table, r);
  };

  // Brand settings: server is the source in server mode; localStorage is a cache.
  function hydrateBrand() {
    if (!isServer() || !session()) return;
    const r = request("GET", "/api/settings/brand");
    if (r.status === 200 && r.data) {
      try {
        localStorage.setItem(
          "clinic_brand",
          JSON.stringify({
            name: r.data.name || "",
            logo: r.data.logo || "",
            phone: r.data.phone || "",
            hours: r.data.hours || "",
            hoursEn: r.data.hoursEn || "",
            open: r.data.open,
            close: r.data.close,
          }),
        );
      } catch (e) {}
    }
  }
  if (typeof window !== "undefined" && typeof setBrand === "function") {
    const _setBrand = setBrand;
    window.setBrand = function (b) {
      if (isServer() && session()) {
        const r = request("PUT", "/api/settings/brand", {
          name: String(b.name || "").trim().slice(0, 60),
          logo: b.logo || "",
          phone: String(b.phone || "").trim().slice(0, 40),
          hours: String(b.hours || "").trim().slice(0, 120),
          hoursEn: String(b.hoursEn || "").trim().slice(0, 120),
          open: b.open,
          close: b.close,
        });
        if (!(r.status >= 200 && r.status < 300)) fail("settings", r);
      }
      return _setBrand(b);
    };
  }

  try {
    if (isServer() && session()) {
      hydrateBrand();
      hydrateAll();
    }
  } catch (e) {
    // Never let initial cache warm-up break the page (TDZ/global scope).
  }

  return {
    isServer: isServer,
    session: session,
    token: token,
    login: login,
    logout: logout,
    request: request,
    hydrate: hydrateAll,
    hydrateTable: hydrateTable,
    mapVisit: mapVisit,
    visitErrorText: visitErrorText,
    visitForAppointment: visitForAppointment,
  };
})();
