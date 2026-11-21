'use strict';
/* بديل خفيف لـ Socket.io للاختبار: غرف + to/except/emit بنفس دلالات الحزمة الحقيقية */
class FakeIO {
  constructor() { this.sockets = new Set(); }
  connect(auth, onEvent) {
    const s = { auth, rooms: new Set([]), onEvent, handshake: { auth }, join(r) { this.rooms.add(r); }, disconnect() { this.gone = true; } };
    this.sockets.add(s); return s;
  }
  _target(rooms, except) {
    return { emit: (ev, payload) => { for (const s of this.sockets) {
      if (s.gone) continue;
      const inRooms = !rooms.length || rooms.some(r => s.rooms.has(r));
      const excluded = except.some(r => s.rooms.has(r));
      if (inRooms && !excluded) s.onEvent(ev, JSON.parse(JSON.stringify(payload)));
    } },
    to: r => this._target(rooms.concat(r), except), except: r => this._target(rooms, except.concat(r)) };
  }
  to(r) { return this._target([].concat(r), []); }
  except(r) { return this._target([], [].concat(r)); }
  emit(ev, p) { return this._target([], []).emit(ev, p); }
}
module.exports = { FakeIO };
