import { ShieldAlert } from "lucide-react";
import { denyUnless } from "@/components/layout/guard";
import { getCurrentUser } from "@/lib/auth/server";
import { FinanceiroScreen } from "@/components/pages/FinanceiroScreen";

export const dynamic = "force-dynamic";

export default async function Page() {
  const denied = await denyUnless("financeiro");
  if (denied) return denied;
  const user = await getCurrentUser();
  if (!user?.canManage || user.viewingAs) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto mb-3 text-amber-500" size={36} />
          <p className="text-lg font-semibold text-slate-800">Somente administradores</p>
          <p className="mt-1 text-sm text-slate-500">Custos e margens ficam visíveis apenas para o administrador.</p>
        </div>
      </div>
    );
  }
  return <FinanceiroScreen />;
}
