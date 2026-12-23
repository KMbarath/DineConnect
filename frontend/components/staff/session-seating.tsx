"use client";

import { useEffect, useState } from "react";
import { Button, Modal } from "@/components/ui";

type AssignedTable = { id: string; number: number; seats_allocated: number };
export type SeatingSession = {
  id: string;
  table_id: string;
  party_size?: number | null;
  tables?: AssignedTable[];
  host_name?: string;
  table_number?: number;
};
export type SeatingTable = { id: string; number: number; capacity: number; available_seats: number };

export function needsAdditionalTables(session: SeatingSession, tables: SeatingTable[]) {
  const primaryTable = tables.find((table) => table.id === session.table_id);
  if (!primaryTable) return true;
  const seatsReservedForParty = session.tables?.find((table) => table.id === primaryTable.id)?.seats_allocated ?? 0;
  return (session.party_size || 1) > primaryTable.available_seats + seatsReservedForParty;
}

export function SessionSeating({
  session,
  tables,
  onClose,
  onApprove,
  onError,
}: {
  session: SeatingSession | null;
  tables: SeatingTable[];
  onClose: () => void;
  onApprove: (tableIds: string[]) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const requiredSeats = session?.party_size || 1;

  useEffect(() => {
    if (session) setSelectedIds(session.tables?.map((table) => table.id) ?? [session.table_id]);
  }, [session]);

  if (!session) return null;

  const freeSeats = (table: SeatingTable) =>
    table.available_seats + (session.tables?.find((assigned) => assigned.id === table.id)?.seats_allocated ?? 0);
  const availableForSelection = tables
    .filter((table) => selectedIds.includes(table.id))
    .reduce((total, table) => total + freeSeats(table), 0);
  const toggleTable = (tableId: string) => {
    if (tableId === session.table_id) return;
    setSelectedIds((current) =>
      current.includes(tableId) ? current.filter((id) => id !== tableId) : [...current, tableId],
    );
  };

  const approve = async () => {
    setSaving(true);
    try {
      await onApprove(selectedIds);
      onClose();
    } catch (error) {
      onError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Assign tables to this party">
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {session.host_name || "This party"} needs {requiredSeats} seat{requiredSeats === 1 ? "" : "s"}.
          Select available tables; the party will share one cart and bill.
        </p>
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {tables.map((table) => {
            const available = freeSeats(table);
            const selected = selectedIds.includes(table.id);
            return (
              <label
                key={table.id}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 ${
                  selected ? "border-forest bg-forest-soft" : "border-line"
                } ${available === 0 && !selected ? "opacity-50" : ""}`}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={table.id === session.table_id || (available === 0 && !selected)}
                    onChange={() => toggleTable(table.id)}
                  />
                  <span>Table {String(table.number).padStart(2, "0")}</span>
                </span>
                <span className="text-xs text-muted">{available}/{table.capacity} seats available</span>
              </label>
            );
          })}
        </div>
        <p className="text-sm">
          Selected capacity: <b>{availableForSelection}</b> / {requiredSeats} required
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={availableForSelection < requiredSeats} onClick={approve}>
            Approve and assign tables
          </Button>
        </div>
      </div>
    </Modal>
  );
}
