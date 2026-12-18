"use client";
import { RestaurantsManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Restaurants() {
  return (<><PageTitle title="Restaurants" sub="Onboard and manage tenants (platform admins)." /><RestaurantsManager /></>);
}
