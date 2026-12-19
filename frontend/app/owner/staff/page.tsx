"use client";
import { StaffManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function OwnerStaff() {
  return (<><PageTitle title="Staff" sub="Manage restaurant team accounts and roles." /><StaffManager /></>);
}
