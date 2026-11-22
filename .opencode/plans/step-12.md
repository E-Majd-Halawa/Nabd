# Step 12 plan
- Add NoShowService with transaction, advisory lock, past محجوز without visit.
- Admin controller POST /admin/jobs/no-show (@Perm manage).
- Register ScheduleModule (disabled via DISABLE_SCHEDULER), cron 00:10 TZ.
- Emit appointments upsert after commit.
- Unit/integration no-show.mjs incl. concurrency.