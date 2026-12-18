"use client";
import { OrdersTable } from "@/components/staff/orders";
import { PageTitle } from "@/components/staff/common";

export default function Orders() {
  return (<><PageTitle title="Orders" sub="Search, filter and update orders." /><OrdersTable /></>);
}
