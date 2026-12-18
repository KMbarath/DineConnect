"use client";
import { SettingsForm } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Settings() {
  return (<><PageTitle title="Settings" sub="Taxes, charges, table-code rules, Wi-Fi and profile." /><SettingsForm /></>);
}
