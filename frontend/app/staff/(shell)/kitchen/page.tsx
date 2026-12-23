"use client";
import { KitchenBoard } from "@/components/staff/orders";
import { PageTitle } from "@/components/staff/common";

export default function Kitchen() {
  return (<><PageTitle title="Kitchen" sub="Dine-in and online orders by stage. New online orders and cancellations trigger an alert." /><KitchenBoard /></>);
}
