import { Shell, ADMIN_NAV } from "@/components/staff/shell";
export default function Layout({ children }: { children: React.ReactNode }) { return <Shell nav={ADMIN_NAV} title="Admin">{children}</Shell>; }
