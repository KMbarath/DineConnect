"use client";
import { Analytics } from "@/components/staff/analytics";
import { PageTitle } from "@/components/staff/common";

export default function OwnerOverview() {
  return (<><PageTitle title="Overview" sub="How the restaurant is doing." /><Analytics compact /></>);
}
