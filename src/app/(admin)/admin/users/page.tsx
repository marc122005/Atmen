import { RoleTable } from "~/components/admin-users/role-table";
import { UsersScreen } from "~/components/admin-users/users-screen";
import { requirePortal } from "~/server/lib/portal-access";

export default async function AdminUsersPage() {
  await requirePortal("admin");
  return (
    <div className="flex flex-col gap-5">
      <UsersScreen />
      <RoleTable />
    </div>
  );
}
