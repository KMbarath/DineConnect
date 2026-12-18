"use client";
import { SessionsList } from "@/components/staff/ops";
import { PageTitle } from "@/components/staff/common";

export default function Sessions() {
  return (<><PageTitle title="Sessions" sub="Approve guest ordering access, refresh table codes and close tables." /><SessionsList /></>);
}
