import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderActions } from "@/components/staff/orders";

const { useStaffMock } = vi.hoisted(() => ({ useStaffMock: vi.fn() }));

vi.mock("@/lib/staff", () => ({ useStaff: useStaffMock }));

afterEach(() => {
  cleanup();
  useStaffMock.mockReset();
});

function renderActions(role: string) {
  useStaffMock.mockReturnValue({
    me: { role, is_super_admin: false },
    api: vi.fn(),
  });
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <OrderActions o={{ id: "order-1", status: "new", assigned_to_user_id: null }} />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("role-based order actions", () => {
  it("keeps owners and managers read-only while showing stage actions to kitchen staff", () => {
    for (const role of ["owner", "manager"]) {
      const readOnlyClient = renderActions(role);
      expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Take it" })).toBeNull();
      readOnlyClient.clear();
      cleanup();
    }

    const kitchenClient = renderActions("kitchen");
    expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take it" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    kitchenClient.clear();
  });
});
