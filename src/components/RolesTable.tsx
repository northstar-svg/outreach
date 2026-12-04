import Link from "next/link";
import { replyRateColor } from "../lib/metrics";

interface Role {
  roleId: string;
  title: string;
  replyRate: number;
  stageCounts: Record<string, number>;
}

interface RolesTableProps {
  roles: Role[];
}

export function RolesTable({ roles }: RolesTableProps) {
  return (
    <table>
      <thead>
        <tr>
          <th>Role</th>
          <th>Reply rate</th>
          <th>Pipeline</th>
        </tr>
      </thead>
      <tbody>
        {roles.map((role) => (
          <tr key={role.roleId}>
            <td>
              <Link href={`/dashboard/${role.roleId}`}>{role.title}</Link>
            </td>
            <td
              data-testid={`reply-rate-${role.roleId}`}
              className={`reply-rate-${replyRateColor(role.replyRate)}`}
            >
              {role.replyRate}%
            </td>
            <td>
              {Object.entries(role.stageCounts)
                .map(([stage, count]) => `${stage}: ${count}`)
                .join(", ")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
