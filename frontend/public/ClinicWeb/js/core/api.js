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
  const mapSpecialty = (s) => ({ id: s.id, name: s.name });
  const mapDoctor = (d) => ({
    id: d.id,
    name: d.name,
    clinic: d.clinicId,
    specialty: d.specialtyId,
    active: d.active !== false,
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
    if (rows) {
      try {
        DB.set(table, rows);
      } catch (e) {
        // localStorage may be full or disabled; never break the page.
        return false;
      }
    }
    return !!rows;
  }
  function hydrateAll() {
    ["clinics", "specialties", "doctors", "patients", "appointments", "visits"].forEach(hydrateTable);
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
      return { name: obj.name };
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

  DB.insert = function (table, obj) {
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
        // Local-only metadata (call log / rebook link) has no backend column.
        return _update(table, id, obj);
      }
    }
    const r = request(method, path, body);
    if (r.status >= 200 && r.status < 300) {
      hydrateTable(table);
      return;
    }
    fail(table, r);
  };

  DB.remove = function (table, id) {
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

  try {
    if (isServer() && session()) hydrateAll();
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
