"use client";
import { RequestsList } from "@/components/staff/ops";
import { PageTitle } from "@/components/staff/common";

export default function Requests() {
  return (<><PageTitle title="Service requests" sub="Water, plates, assistance and more from your tables." /><RequestsList /></>);
}
