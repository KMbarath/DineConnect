import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FloorBoard } from "@/components/staff/floor";
import { SessionsList } from "@/components/staff/ops";
import { ToastProvider } from "@/components/ui";

const { apiMock, staffMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  staffMock: { role: "owner" as string },
}));

vi.mock("@/lib/staff", () => ({
  useStaff: () => ({
    api: apiMock,
    me: { role: staffMock.role, is_super_admin: false },
    can: (...roles: string[]) => roles.includes(staffMock.role),
  }),
}));

const pendingSession = {
  id: "session-pending",
  table_id: "table-1",
  table_number: 1,
  host_name: "Guest",
  status: "pending",
  created_at: new Date().toISOString(),
};

function renderWithQuery(ui: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

afterEach(() => {
  cleanup();
  apiMock.mockReset();
  staffMock.role = "owner";
});

describe("owner session access", () => {
  it("shows session status to owners without approval, code, or close controls", async () => {
    apiMock.mockResolvedValue({ data: [pendingSession, { ...pendingSession, id: "session-active", status: "active" }] });
    const queryClient = renderWithQuery(<SessionsList />);

    expect(await screen.findByText("pending", { exact: true })).toBeTruthy();
    expect(screen.getByText("active", { exact: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New code" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    queryClient.clear();
  });

  it("lets owners see a pending floor request and session details without action controls", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === "/staff/floor") return Promise.resolve({
        data: [{ id: "table-1", number: 1, capacity: 4, status: "activation_requested", guests: 1, session_count: 1 }],
        pending_requests: [pendingSession],
      });
      if (path === "/staff/tables/table-1") return Promise.resolve({
        table: { number: 1, capacity: 4 },
        status: "activation_requested",
        sessions: [{
          id: pendingSession.id,
          status: "pending",
          started_at: new Date().toISOString(),
          duration_minutes: 0,
          guests: [{ id: "guest-1", name: "Guest", role: "host" }],
          service_requests: [],
          cart: { items: [] },
          orders: [],
          bill: null,
        }],
      });
      throw new Error(`Unexpected request: ${path}`);
    });
    const queryClient = renderWithQuery(<FloorBoard />);

    expect(await screen.findByText(/Waiting for staff approval/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Table 1,/ }));
    expect(await screen.findByText("Guest's private order")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Generate party code" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close party session" })).toBeNull();
    queryClient.clear();
  });

  it("keeps session approval available to managers", async () => {
    staffMock.role = "manager";
    apiMock.mockResolvedValue({ data: [pendingSession] });
    const queryClient = renderWithQuery(<SessionsList />);

    expect(await screen.findByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
    queryClient.clear();
  });
});
