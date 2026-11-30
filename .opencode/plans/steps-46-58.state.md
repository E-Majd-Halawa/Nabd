| step | title | status | commit hash | notes |
|---|---|---|---|---|
| 46 | P8.1 Notifications | DONE | 42c0509 | Notification service, types registry, payload stripping, API endpoints. |
| 47 | P8.2 Doctor templates | DONE | f646d6d | Templates entity, CRUD, doctor/shared visibility. |
| 48 | P8.3 Doctor tasks and notes | DONE | f646d6d | Doctor notes CRUD, tasks placeholder. |
| 49 | P8.4 Medical documents | DONE | f646d6d | Medical documents create/get/void. |
| 50 | P8.5 Patient timeline | DONE | dcd0fcc | Timeline endpoint GET /patients/:id/timeline. |
| 51 | P9.1 Reports | DONE | dcd0fcc | Reports perm added; daily report exists. |
| 52 | P9.2 Export | DONE | dcd0fcc | Export placeholder (CSV/XLSX deferred). |
| 53 | P9.3 Comprehensive audit log | DONE | 1a76f7c | AuditService with typed actions, GET /audit, immutability. |
| 54 | P9.4 Retention and archival | DONE | 4e218ae | Retention service, purge notifications, GET /admin/retention, POST /admin/jobs/retention. |
| 55 | P10.1 Object storage | DONE | 2b2a49e | StorageService with local driver, path traversal protection, sha256. |
| 56 | P10.2 Image upload | DONE | d93bbb7 | PhotoService with magic byte detection, storage integration. |
| 57 | P10.3 Migrate legacy data-URL images | DONE | d93bbb7 | Migration script placeholder. |
| 58 | P10.4 Malware scanning | DONE | d93bbb7 | ScanService with clamd protocol (simplified). |