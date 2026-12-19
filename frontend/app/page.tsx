import Link from "next/link";
import { ChevronRight, QrCode, Smartphone, UtensilsCrossed, UsersRound } from "lucide-react";

export const dynamic = "force-dynamic";

export default function Home() {
  const demoTableUrl = process.env.DEMO_TABLE_URL;

  return (
    <main className="relative min-h-[100dvh] overflow-hidden bg-paper">
      <div className="absolute inset-x-0 top-0 h-72 bg-forest-soft/70" />
      <div className="relative mx-auto flex min-h-[100dvh] max-w-5xl flex-col px-5 pb-8 pt-5 sm:px-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-display text-xl font-semibold text-forest" aria-label="DineConnect home">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest text-white">
              <UtensilsCrossed size={20} />
            </span>
            DineConnect
          </Link>
          <Link href="/staff/login" className="rounded-xl px-3 py-2 text-sm font-medium text-forest hover:bg-card/70">
            Staff sign in
          </Link>
        </header>

        <section className="flex flex-1 items-center py-12">
          <div className="grid w-full items-center gap-10 lg:grid-cols-[1.15fr_.85fr]">
            <div className="max-w-xl">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-forest/15 bg-card/80 px-3 py-1 text-sm font-medium text-forest">
                <Smartphone size={16} />
                Table-side ordering
              </p>
              <h1 className="text-5xl leading-[1.02] text-ink sm:text-6xl">
                Dinner starts at the table.
              </h1>
              <p className="mt-5 max-w-lg text-lg leading-8 text-muted">
                Scan your table code, browse the menu, share a cart and order without leaving your seat.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                {demoTableUrl ? (
                  <Link href={demoTableUrl} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-forest px-5 font-medium text-white shadow-soft transition-colors hover:bg-forest-dark">
                    Try demo table
                    <ChevronRight size={18} />
                  </Link>
                ) : (
                  <Link href="#customer-entry" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-forest px-5 font-medium text-white shadow-soft transition-colors hover:bg-forest-dark">
                    How customers get started
                    <ChevronRight size={18} />
                  </Link>
                )}
                <Link
                  href="/staff/login"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-line bg-card px-5 font-medium text-ink shadow-soft hover:bg-white"
                >
                  Open staff app
                </Link>
              </div>
            </div>

            <div className="mx-auto w-full max-w-sm">
              <div className="rounded-[2rem] border border-line bg-card p-5 shadow-soft">
                <div className="rounded-[1.25rem] bg-forest p-6 text-white">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-white/70">Welcome to</p>
                      <p className="mt-1 font-display text-2xl">The Grand Kitchen</p>
                    </div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
                      <QrCode size={26} />
                    </span>
                  </div>
                </div>
                <div className="px-2 py-5">
                  <p className="text-sm font-medium text-ink">How it works</p>
                  <ol className="mt-4 space-y-4 text-sm text-muted">
                    <li className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest-soft font-semibold text-forest">1</span><span>Scan the QR code or NFC tag on your table.</span></li>
                    <li className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest-soft font-semibold text-forest">2</span><span>Request access and ask the waiter to approve it.</span></li>
                    <li className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest-soft font-semibold text-forest">3</span><span>Browse, share a cart and place your order.</span></li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="customer-entry" aria-label="Choose an account flow" className="grid gap-4 pb-8 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-soft text-forest"><UsersRound size={21} /></span>
              <div>
                <h2 className="font-display text-xl">Restaurant staff</h2>
                <p className="text-sm text-muted">Role-based team accounts</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-muted">
              Owners and managers create staff accounts and assign roles such as Manager, Waiter or Kitchen. Only owners can create another owner account.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/staff/login?next=%2Fadmin%2Fstaff" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-medium text-white hover:bg-forest-dark">
                Create staff accounts <ChevronRight size={17} />
              </Link>
              <Link href="/staff/login" className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-medium text-forest hover:bg-forest-soft">
                Staff sign in
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-soft text-forest"><QrCode size={21} /></span>
              <div>
                <h2 className="font-display text-xl">Customers</h2>
                <p className="text-sm text-muted">A guest account for each table session</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-muted">
              Customers do not need a permanent account. Scan the QR code at your table, enter your name and request access. The waiter approves the guest session before ordering.
            </p>
            <div className="mt-5">
              {demoTableUrl ? (
                <Link href={demoTableUrl} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink hover:bg-paper">
                  Try the customer guest flow <ChevronRight size={17} />
                </Link>
              ) : (
                <p className="text-sm font-medium text-forest">Use the QR code or NFC tag at your table to open its ordering page.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
