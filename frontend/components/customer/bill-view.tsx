import { Card } from "@/components/ui";
import { money } from "@/lib/utils";

export function BillView({ bill }: { bill: any }) {
  const rows: [string, string][] = [["Subtotal", bill.subtotal]];
  if (Number(bill.discount) > 0) rows.push(["Discount", `-${bill.discount}`]);
  if (Number(bill.service_charge) > 0) rows.push(["Service charge", bill.service_charge]);
  rows.push(["Taxes", bill.tax]);
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line bg-forest-soft p-4"><p className="font-display text-lg">{bill.restaurant_name}</p><p className="text-sm text-muted">{bill.table_numbers?.length > 1 ? `Tables ${bill.table_numbers.map((number: number) => String(number).padStart(2, "0")).join(", ")}` : `Table ${String(bill.table_number).padStart(2, "0")}`} · Orders {bill.orders.join(", ")}</p>{bill.receipt_number && <p className="mt-1 text-xs text-muted">Receipt {bill.receipt_number}</p>}</div>
      <ul className="divide-y divide-line text-sm">{bill.items.map((i: any, n: number) => <li key={n} className="flex justify-between gap-3 px-4 py-2"><span>{i.quantity} × {i.name}<span className="block text-xs text-muted">{money(i.unit_price)} each · {i.order_number}</span></span><span>{money(i.line_total)}</span></li>)}</ul>
      <div className="space-y-1 border-t border-line p-4 text-sm">
        {rows.map(([l, v]) => <div key={l} className="flex justify-between"><span className="text-muted">{l}</span><span>{v.startsWith("-") ? `− ${money(v.slice(1))}` : money(v)}</span></div>)}
        <div className="flex justify-between border-t border-line pt-2 text-lg font-semibold"><span>Total</span><span>{money(bill.total)}</span></div>
        {Number(bill.amount_paid) > 0 && <div className="flex justify-between text-ok"><span>Paid</span><span>{money(bill.amount_paid)}</span></div>}
        {Number(bill.amount_paid) > 0 && Number(bill.amount_due) > 0 && <div className="flex justify-between font-semibold"><span>Due</span><span>{money(bill.amount_due)}</span></div>}
      </div>
    </Card>
  );
}
