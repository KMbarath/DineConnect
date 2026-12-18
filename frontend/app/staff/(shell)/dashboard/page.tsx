"use client";
import { FloorBoard } from "@/components/staff/floor";
import { PageTitle } from "@/components/staff/common";

export default function Dashboard() {
  return (<><PageTitle title="Floor" sub="Every table at a glance. Updates live." /><FloorBoard /></>);
}
