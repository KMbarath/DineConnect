"use client";
import { MenuManager } from "@/components/staff/manage";
import { CategoriesManager } from "@/components/staff/manage";
import { PageTitle } from "@/components/staff/common";

export default function Menu() {
  return (<><PageTitle title="Menu" sub="Categories and dishes." /><div className="space-y-10"><section><h2 className="mb-3 text-xl">Categories</h2><CategoriesManager /></section><section><h2 className="mb-3 text-xl">Dishes</h2><MenuManager /></section></div></>);
}
