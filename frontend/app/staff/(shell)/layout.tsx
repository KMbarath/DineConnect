import { Shell, STAFF_NAV } from "@/components/staff/shell";
export default function Layout({ children }: { children: React.ReactNode }) { return <Shell nav={STAFF_NAV} title="Staff">{children}</Shell>; }
