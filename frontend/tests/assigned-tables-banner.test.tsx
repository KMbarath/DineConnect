import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssignedTablesBanner } from "@/components/customer/assigned-tables-banner";

const { callMock } = vi.hoisted(() => ({ callMock: vi.fn() }));

vi.mock("@/components/customer/session-context", () => ({
  useTable: () => ({ guest: { sessionId: "session-1" }, call: callMock }),
}));

function renderBanner() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AssignedTablesBanner />
    </QueryClientProvider>,
  );
  return queryClient;
}

afterEach(() => {
  cleanup();
  callMock.mockReset();
});

describe("customer assigned tables", () => {
  it("shows all tables and party size after staff activates the session", async () => {
    callMock.mockResolvedValue({
      status: "active",
      party_size: 6,
      table: { id: "table-5", number: 5 },
      tables: [
        { id: "table-5", number: 5, seats_allocated: 4 },
        { id: "table-6", number: 6, seats_allocated: 2 },
      ],
    });
    const queryClient = renderBanner();

    expect(await screen.findByRole("status", { name: "Assigned tables" })).toBeTruthy();
    expect(screen.getByText("Your party is seated at Tables 05 and 06")).toBeTruthy();
    expect(screen.getByText("Reserved for 6 guests · one shared order and bill")).toBeTruthy();
    queryClient.clear();
  });

  it("does not show an allocation while staff approval is pending", async () => {
    callMock.mockResolvedValue({
      status: "pending",
      party_size: 6,
      table: { id: "table-5", number: 5 },
      tables: [{ id: "table-5", number: 5, seats_allocated: 4 }],
    });
    const queryClient = renderBanner();

    await waitFor(() => expect(callMock).toHaveBeenCalledOnce());
    expect(screen.queryByRole("status", { name: "Assigned tables" })).toBeNull();
    queryClient.clear();
  });
});
