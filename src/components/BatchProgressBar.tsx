interface BatchProgressBarProps {
  total: number;
  completed: number;
  failed: number;
}

export function BatchProgressBar({ total, completed, failed }: BatchProgressBarProps) {
  const succeeded = completed - failed;
  const pending = total - completed;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);

  const pct = (n: number) => (total === 0 ? "0%" : `${(n / total) * 100}%`);

  return (
    <div className="batch-progress">
      <span className="batch-progress-percent">{percentage}%</span>
      <div className="batch-progress-track">
        <div
          data-testid="segment-succeeded"
          className="batch-progress-segment batch-progress-segment-succeeded"
          style={{ width: pct(succeeded) }}
        />
        <div
          data-testid="segment-failed"
          className="batch-progress-segment batch-progress-segment-failed"
          style={{ width: pct(failed) }}
        />
        <div
          data-testid="segment-pending"
          className="batch-progress-segment batch-progress-segment-pending"
          style={{ width: pct(pending) }}
        />
      </div>
      {/* Color alone must never be the only way to read status (WCAG 1.4.1)
          — this text legend repeats what each segment's color shows. */}
      <p className="batch-progress-legend">
        {succeeded} succeeded, {failed} failed, {pending} pending
      </p>
    </div>
  );
}
