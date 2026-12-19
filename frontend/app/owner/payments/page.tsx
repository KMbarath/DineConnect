"use client";
import { PaymentsList } from "@/components/staff/ops";
import { PageTitle } from "@/components/staff/common";

export default function OwnerPayments() {
  return (<><PageTitle title="Payments" sub="Online and counter payments, with refunds." /><PaymentsList /></>);
}
