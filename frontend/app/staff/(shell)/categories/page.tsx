"use client";
import { CategoriesManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Categories() {
  return (<><PageTitle title="Categories" sub="Organise how the menu is grouped." /><CategoriesManager /></>);
}
