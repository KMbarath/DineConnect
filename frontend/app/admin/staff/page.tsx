"use client";
import { StaffManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function StaffPage() {
  return (<><PageTitle title="Staff" sub="Accounts and roles." /><StaffManager /></>);
}
