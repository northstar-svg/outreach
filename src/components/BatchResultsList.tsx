interface Failure {
  candidateId: string;
  name?: string;
  error: string;
}

interface BatchResultsListProps {
  failures: Failure[];
}

export function BatchResultsList({ failures }: BatchResultsListProps) {
  return (
    <ul>
      {failures.map((failure) => (
        <li key={failure.candidateId} data-testid="failure-row">
          <span>{failure.name ?? failure.candidateId}</span>: <span>{failure.error}</span>
        </li>
      ))}
    </ul>
  );
}
