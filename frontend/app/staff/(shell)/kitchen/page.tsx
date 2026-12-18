"use client";
import { KitchenBoard } from "@/components/staff/orders";
import { PageTitle } from "@/components/staff/common";

export default function Kitchen() {
  return (<><PageTitle title="Kitchen" sub="Incoming orders by stage. A chime plays for each new one." /><KitchenBoard /></>);
}
