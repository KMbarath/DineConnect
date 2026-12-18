"use client";
import { TablesManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Tables() {
  return (<><PageTitle title="Tables & QR codes" sub="Print QR codes and copy the NFC link for each table." /><TablesManager /></>);
}
