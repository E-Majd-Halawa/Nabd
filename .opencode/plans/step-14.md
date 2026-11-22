# Step 14 plan
- Add WaitlistEntry + Notification entities and migration.
- WaitlistService CRUD, duplicate detection, status transitions, remove.
- Hook onSlotFreed on cancel/reschedule/no-show: FIFO match, notified, notification row, realtime waitlist:match.
- SlotsService.isValidSlot added.
- Role checks: GET admin/reception; writes reception only.