"use client";
import { SessionsList } from "@/components/staff/ops";
import { PageTitle } from "@/components/staff/common";

export default function Sessions() {
  return (<><PageTitle title="Sessions" sub="View active table sessions and guest ordering access." /><SessionsList /></>);
}
