// Consistent check for disabling scheduled cron workers.
export function isSchedulerDisabled(): boolean {
  return ['1', 'true'].includes(
    String(process.env.DISABLE_SCHEDULER ?? '')
      .trim()
      .toLowerCase(),
  );
}
