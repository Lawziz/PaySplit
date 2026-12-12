import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Wallet } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { WalletStatusControl } from "@/components/wallet-status-control";
import { WalletTransferForm } from "@/components/wallet-transfer-form";
import { requireUser } from "@/lib/auth";
import { getLedgerAccountBalance, getLedgerAccountTransactions } from "@/lib/domain/ledger";
import { formatTransactionReference } from "@/lib/ledger-display";
import { formatNaira } from "@/lib/money";

type RouteContext = { params: Promise<{ id: string }> };

export default async function WalletDetailPage(context: RouteContext) {
  const { id } = await context.params;
  const { supabase, user } = await requireUser();
  const [{ data: wallet, error: walletError }, balanceKobo, activity, { data: rule, error: ruleError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("wallets").select("id,name,category,description,target_kobo,status").eq("id", id).eq("user_id", user.id).maybeSingle(),
    getLedgerAccountBalance(user.id, `wallet:${id}`),
    getLedgerAccountTransactions(user.id, `wallet:${id}`, 10),
    supabase.from("split_rules").select("id,name,status").eq("user_id", user.id).eq("destination_type", "wallet").eq("destination_id", id).neq("status", "archived").maybeSingle(),
    supabase.from("profiles").select("kyc_status").eq("id", user.id).single(),
  ]);
  if (walletError || ruleError || profileError) throw new Error("Could not load wallet details.");
  if (!wallet) notFound();

  const status = (wallet.status === "archived" ? "archived" : "active") as "active" | "archived";
  const target = wallet.target_kobo == null ? null : BigInt(wallet.target_kobo);
  const balance = BigInt(balanceKobo);
  const progressBasisPoints = target && target > BigInt(0)
    ? Number((balance * BigInt(10000)) / target)
    : 0;
  const progressPercent = `${Math.min(10000, progressBasisPoints) / 100}`;

  return <>
    <PageHeading
      title={wallet.name}
      description={`${wallet.category}${wallet.description ? ` · ${wallet.description}` : ""}`}
      action={<Link href="/wallets" className="btn-secondary"><ArrowLeft size={16} /> Wallets</Link>}
    />
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <section className="surface space-y-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="rounded-xl bg-sky-100 p-3 text-sky-600"><Wallet /></div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize text-slate-700">{status}</span>
        </div>
        <div>
          <p className="text-sm text-muted">Ledger balance</p>
          <p className="mt-1 text-3xl font-bold">{formatNaira(balanceKobo)}</p>
        </div>
        {target ? <div>
          <div className="flex justify-between text-sm"><span>Goal progress</span><span>{progressPercent}%</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700"><div className="h-full bg-sky-400" style={{ width: `${Math.min(10000, progressBasisPoints) / 100}%` }} /></div>
          <p className="mt-2 text-xs text-muted">Target {formatNaira(String(wallet.target_kobo))}</p>
        </div> : <p className="text-sm text-muted">No savings goal set.</p>}
        <div className="flex flex-wrap gap-3">
          {status === "active" && <WalletTransferForm walletId={id} balanceKobo={balanceKobo.toString()} canMoveFunds={profile.kyc_status === "approved"} />}
          <Link href={`/wallets/${id}/edit`} className="btn-secondary"><Pencil size={15} /> Edit wallet</Link>
          <WalletStatusControl walletId={id} status={status} />
        </div>
      </section>

      <section className="surface p-6">
        <h2 className="font-semibold">Linked split rule</h2>
        {rule ? <Link href={`/rules/${rule.id}`} className="mt-3 block rounded-xl border border-line p-4 hover:border-sky-500/50">
          <p className="font-medium">{rule.name}</p>
          <p className="mt-1 text-xs capitalize text-muted">{rule.status}</p>
        </Link> : <p className="mt-3 text-sm text-muted">No split rule is linked to this wallet.</p>}
      </section>
    </div>
    <section className="surface mt-5 p-6">
      <h2 className="font-semibold">Recent wallet activity</h2>
      {activity.length ? <div className="mt-4 divide-y divide-line">
        {activity.map((item) => {
          const isWalletToSalary = item.transactionType === "wallet_to_salary";
          const prefix = isWalletToSalary ? "" : item.direction === "credit" ? "+" : "-";
          const amountToneClass = isWalletToSalary
            ? "text-slate-800"
            : item.direction === "credit"
              ? "text-emerald-700"
              : "text-rose-700";

          return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="text-sm font-medium">{item.description || item.transactionType.replaceAll("_", " ")}</p><p className="mt-1 text-xs text-muted">{new Date(item.createdAt).toLocaleString("en-NG")} · <span title={item.reference}>{formatTransactionReference(item.transactionId, item.createdAt)}</span></p></div>
            <div className="text-right"><p className={`text-sm font-semibold tabular-nums ${amountToneClass}`}>{prefix}{formatNaira(item.amountKobo)}</p><p className="mt-1 text-xs capitalize text-muted">{item.status}</p></div>
          </div>;
        })}
      </div> : <p className="mt-3 text-sm text-muted">No ledger activity for this wallet yet.</p>}
    </section>
  </>;
}