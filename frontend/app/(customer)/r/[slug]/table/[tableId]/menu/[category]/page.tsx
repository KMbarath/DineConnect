"use client";
import { useParams } from "next/navigation";
import { MenuView } from "@/components/menu/menu-view";
export default function MenuCategory() { const { category } = useParams<{ category: string }>(); return <MenuView initialCategory={category} />; }
