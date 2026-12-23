"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { Card, ErrorNote } from "@/components/ui";
import { pad2 } from "@/lib/utils";

type SessionDetails = {
  status: string;
  party_size: number | null;
  table: { id: string; number: number };
  tables: { id: string; number: number; seats_allocated: number }[];
};

export function AssignedTablesBanner() {
  const { guest, call } = useTable();
  const session = useQuery({
    queryKey: ["session-details", guest?.sessionId],
    queryFn: () => call<SessionDetails>(`/sessions/${guest!.sessionId}`),
    enabled: !!guest,
    refetchInterval: (query) => query.state.data?.status === "pending" ? 3000 : false,
  });

  if (!guest || session.isLoading) return null;
  if (session.error) return <div className="px-4 pt-3"><ErrorNote error={session.error} retry={() => session.refetch()} /></div>;
  if (!session.data || !["active", "bill_requested"].includes(session.data.status)) return null;

  const tables = session.data.tables.length
    ? session.data.tables
    : [{ id: session.data.table.id, number: session.data.table.number, seats_allocated: 0 }];
  const tableNames = tables.map((table) => pad2(table.number));
  const assignedTables = tableNames.length === 1
    ? `Table ${tableNames[0]}`
    : `Tables ${tableNames.slice(0, -1).join(", ")} and ${tableNames[tableNames.length - 1]}`;

  return (
    <Card role="status" aria-label="Assigned tables" className="mx-4 mt-3 flex items-start gap-3 border-forest/20 bg-forest-soft p-3">
      <MapPin size={18} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
      <div>
        <p className="font-medium text-forest">Your party is seated at {assignedTables}</p>
        {session.data.party_size && <p className="mt-0.5 text-sm text-muted">Reserved for {session.data.party_size} guests · one shared order and bill</p>}
      </div>
    </Card>
  );
}
