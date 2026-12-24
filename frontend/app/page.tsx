import Link from "next/link";
import { ChevronRight, QrCode, UtensilsCrossed, UsersRound } from "lucide-react";

export const dynamic = "force-dynamic";

export default function Home() {
  const demoTableUrl = process.env.DEMO_TABLE_URL;

  return (
    <main className="relative min-h-[100dvh] overflow-hidden bg-paper">
      <div className="absolute inset-x-0 top-0 h-72 bg-forest-soft/70" />
      <div className="relative mx-auto flex min-h-[100dvh] max-w-5xl flex-col px-5 pb-8 pt-5 sm:px-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-display text-xl font-semibold text-forest" aria-label="DineConnect home">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest text-on-primary">
              <UtensilsCrossed size={20} />
            </span>
            DineConnect
          </Link>
          <Link href="#dine-in" className="rounded-xl px-3 py-2 text-sm font-medium text-muted hover:bg-card/70">
            Dine-in QR
          </Link>
        </header>

        <section className="flex flex-1 flex-col justify-center py-12">
          <div className="mx-auto w-full max-w-3xl">
            <div className="mb-8 text-center">
              <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-forest">Welcome to DineConnect</p>
              <h1 className="font-display text-4xl leading-tight text-ink sm:text-5xl">How would you like to continue?</h1>
              <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-muted">
                Choose your account type to go to the right sign-in or sign-up page.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <section className="flex flex-col rounded-3xl border border-line bg-card p-6 shadow-soft sm:p-8" aria-labelledby="customer-heading">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-soft text-forest">
                  <UsersRound size={23} />
                </span>
                <h2 id="customer-heading" className="mt-5 font-display text-2xl text-ink">Customer</h2>
                <p className="mt-2 min-h-14 text-sm leading-6 text-muted">
                  Order food for pickup or delivery and book a table at the restaurant.
                </p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <Link href="/customer/login" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-paper">
                    Sign in
                  </Link>
                  <Link href="/customer/signup" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-medium text-on-primary hover:bg-forest-dark">
                    Sign up <ChevronRight size={17} />
                  </Link>
                </div>
              </section>

              <section className="flex flex-col rounded-3xl border border-line bg-card p-6 shadow-soft sm:p-8" aria-labelledby="restaurant-heading">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-soft text-forest">
                  <UtensilsCrossed size={23} />
                </span>
                <h2 id="restaurant-heading" className="mt-5 font-display text-2xl text-ink">Restaurant</h2>
                <p className="mt-2 min-h-14 text-sm leading-6 text-muted">
                  Create a restaurant workspace or sign in to manage your team, menu and table orders.
                </p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <Link href="/staff/login" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-medium text-on-primary hover:bg-forest-dark">
                    Restaurant sign in <ChevronRight size={17} />
                  </Link>
                  <Link href="/staff/signup" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-paper">
                    Create account <ChevronRight size={17} />
                  </Link>
                </div>
              </section>
            </div>

            <section id="dine-in" className="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-surface/80 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-soft text-forest">
                  <QrCode size={20} />
                </span>
                <div>
                  <h2 className="font-medium text-ink">Already seated? Use your table QR code</h2>
                  <p className="mt-1 text-sm leading-5 text-muted">
                    Dine-in ordering is a separate flow and does not use customer or restaurant accounts.
                  </p>
                </div>
              </div>
              {demoTableUrl && (
                <Link href={demoTableUrl} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 text-sm font-medium text-ink hover:bg-paper">
                  Try demo table <ChevronRight size={16} />
                </Link>
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
