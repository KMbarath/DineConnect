"use client";
import { TablesManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Tables() {
  return (<><PageTitle title="Tables" sub="Add or remove tables and manage their QR codes." /><TablesManager /></>);
}
