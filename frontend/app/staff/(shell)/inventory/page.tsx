"use client";
import { InventoryManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Inventory() {
  return (<><PageTitle title="Inventory" sub="Track stock. Dishes switch off automatically at zero." /><InventoryManager /></>);
}
