import { OnlineHeader } from "@/components/customer/online-header";

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <><OnlineHeader />{children}</>;
}
