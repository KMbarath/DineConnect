"use client";
import { TableProvider } from "@/components/customer/session-context";
import { BottomNav, FloatingCart } from "@/components/customer/chrome";
import { AssignedTablesBanner } from "@/components/customer/assigned-tables-banner";

export default function TableLayout({ children }: { children: React.ReactNode }) {
  return (
    <TableProvider>
      <div className="mx-auto min-h-screen max-w-xl pb-28">
        <AssignedTablesBanner />
        {children}
      </div>
      <FloatingCart />
      <BottomNav />
    </TableProvider>
  );
}
