"use client";
import { BillingList } from "@/components/staff/ops";
import { PageTitle } from "@/components/staff/common";

export default function Billing() {
  return (<><PageTitle title="Billing" sub="Bills awaiting payment. Record cash or card-machine payments here." /><BillingList /></>);
}
