import { requireAdminRole } from '@/lib/server-auth';
import UserManagementWorkspace from '@/components/admin/UserManagementWorkspace';

export default async function AdminUsersPage() {
  const { errorResponse, session } = await requireAdminRole('users');

  if (errorResponse || !session) {
    const status = errorResponse?.status;
    return (
      <section className="max-w-xl rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] p-6 sm:p-8" role="alert">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#8C7B87]">User management</p>
        <h1 className="mt-2">{status === 401 ? 'Sign in required' : 'SuperAdmin access required'}</h1>
        <p className="mt-3 text-sm leading-6 text-[#766B7C]">
          {status === 401
            ? 'Sign in with an authorized account to manage users.'
            : 'This workspace is available to SuperAdmin accounts only.'}
        </p>
      </section>
    );
  }

  return <UserManagementWorkspace currentUserId={session.user.id} />;
}
