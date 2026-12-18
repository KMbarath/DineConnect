"use client";
import { Analytics } from "@/components/staff/analytics";
import { PageTitle } from "@/components/staff/common";

export default function Reports() {
  return (<><PageTitle title="Reports" sub="Sales, dishes, peak hours, table utilisation. Export to CSV." /><Analytics /></>);
}
