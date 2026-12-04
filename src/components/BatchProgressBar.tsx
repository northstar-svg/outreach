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
    <div>
      <span>{percentage}%</span>
      <div style={{ display: "flex", width: "100%" }}>
        <div data-testid="segment-succeeded" style={{ width: pct(succeeded), background: "green" }} />
        <div data-testid="segment-failed" style={{ width: pct(failed), background: "red" }} />
        <div data-testid="segment-pending" style={{ width: pct(pending), background: "gray" }} />
      </div>
    </div>
  );
}
