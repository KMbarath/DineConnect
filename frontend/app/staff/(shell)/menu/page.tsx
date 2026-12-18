"use client";
import { MenuManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Menu() {
  return (<><PageTitle title="Menu" sub="Dishes, availability and photos." /><MenuManager /></>);
}
