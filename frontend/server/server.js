'use strict';
/* تشغيل:  cd server && npm install && npm start     ثم افتح  http://localhost:3000
   متغيرات اختيارية: PORT، DB_FILE (افتراضي ./clinic.db)، ALLOW_ORIGIN (إن كانت الواجهة على نطاق آخر) */
const http = require('node:http');
const path = require('node:path');
const { Server } = require('socket.io');
const { open } = require('./store');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.resolve(__dirname, '..');
const store = open(process.env.DB_FILE || path.join(__dirname, 'clinic.db'));

let app;   // يُنشأ بعد io (الاعتماد دائري)؛ المعالج يقرأه وقت الطلب
const server = http.createServer((req, res) => app.handler(req, res));
const io = new Server(server, {
  maxHttpBufferSize: 5e6,
  cors: process.env.ALLOW_ORIGIN ? { origin: process.env.ALLOW_ORIGIN } : undefined,
});
const SITE = path.resolve(ROOT, '..');   // مجلد صفحة نبض (index.html بجوار ClinicWeb): تُخدم من /site/ إن وُجدت
app = createApp({
  store, io, root: ROOT, log: (...a) => console.log(...a),
  siteRoot: require('node:fs').existsSync(path.join(SITE, 'index.html')) ? SITE : null,
  publicOrigin: process.env.PUBLIC_ORIGIN || '*',            // نطاق صفحة نبض إن استُضيفت خارج هذا الخادم
  trustProxy: process.env.TRUST_PROXY === '1',               // خلف nginx/Cloudflare: اقرأ عنوان العميل من x-forwarded-for
});
io.on('connection', app.onConnection);

server.listen(PORT, () => console.log(`ClinicWeb على http://localhost:${PORT}  (قاعدة البيانات: ${process.env.DB_FILE || 'server/clinic.db'})`));
process.on('SIGINT', () => { store.close(); process.exit(0); });
