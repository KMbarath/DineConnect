"use client";
import { SettingsForm } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Settings() {
  return (<><PageTitle title="Settings" sub="Taxes, table codes, Wi-Fi and your profile." /><SettingsForm /></>);
}
