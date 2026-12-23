import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Shell } from "@/components/staff/shell";

const { useStaffMock, usePathnameMock } = vi.hoisted(() => ({
  useStaffMock: vi.fn(),
  usePathnameMock: vi.fn(),
}));

vi.mock("@/lib/staff", () => ({
  StaffProvider: ({ children }: { children: ReactNode }) => children,
  useStaff: useStaffMock,
}));

vi.mock("next/navigation", () => ({
  usePathname: usePathnameMock,
}));

function staffState(role: string) {
  return {
    me: { id: "staff-1", role, full_name: "Test User", is_super_admin: false, memberships: [] },
    restaurants: [{ id: "restaurant-1", name: "The Grand Kitchen" }],
    activeRestaurantId: "restaurant-1",
    connected: true,
    logout: vi.fn(),
    feed: [],
    requestCounts: { pending_sessions: 0, service_requests: 0, new_orders: 0, bill_requests: 0, online_orders: 0, reservations: 0 },
    notifications: [] as { id: string; type: string; title: string; body: string | null; created_at: string; read_at: string | null }[],
    markNotificationsRead: vi.fn().mockResolvedValue(true),
    sound: true,
    setSound: vi.fn(),
  };
}

beforeEach(() => {
  usePathnameMock.mockReturnValue("/staff/dashboard");
});

afterEach(() => {
  cleanup();
  useStaffMock.mockReset();
  usePathnameMock.mockReset();
});

describe("single-restaurant workspace navigation", () => {
  it("shows owner operations and management in one workspace without platform restaurant switching", () => {
    useStaffMock.mockReturnValue(staffState("owner"));
    render(<Shell><div>Workspace content</div></Shell>);

    expect(screen.getAllByRole("link", { name: "Floor" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Overview" }).getAttribute("href")).toBe("/owner/dashboard");
    expect(screen.getByRole("link", { name: "Staff" }).getAttribute("href")).toBe("/owner/staff");
    expect(screen.queryByRole("link", { name: "Restaurants" })).toBeNull();
    expect(screen.queryByLabelText("Active restaurant")).toBeNull();
  });

  it("keeps owner-management pages hidden from floor staff", () => {
    useStaffMock.mockReturnValue(staffState("waiter"));
    render(<Shell><div>Workspace content</div></Shell>);

    expect(screen.getAllByRole("link", { name: "Floor" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Requests" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Staff" })).toBeNull();
  });

  it("keeps management pages exclusive to the owner while managers retain operations", () => {
    useStaffMock.mockReturnValue(staffState("manager"));
    render(<Shell><div>Workspace content</div></Shell>);

    expect(screen.getAllByRole("link", { name: "Orders" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Staff" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
  });

  it("does not grant Owner navigation to a super-admin account", () => {
    const state = staffState("super_admin");
    state.me.is_super_admin = true;
    state.me.full_name = "Platform Admin";
    useStaffMock.mockReturnValue(state);
    render(<Shell><div>Workspace content</div></Shell>);

    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Staff" })).toBeNull();
    expect(screen.queryByText("Owner workspace")).toBeNull();
  });

  it("opens the mobile more menu for additional workspace pages", () => {
    useStaffMock.mockReturnValue(staffState("owner"));
    render(<Shell><div>Workspace content</div></Shell>);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    expect(screen.getByRole("dialog", { name: "Restaurant workspace navigation" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "More workspace pages" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Settings" }).length).toBeGreaterThan(0);
  });

  it("shows a pending-session dot on its navigation button and recent alerts in the bell", () => {
    const state = staffState("waiter");
    state.requestCounts.pending_sessions = 1;
    state.notifications = [{
      id: "notification-1",
      type: "activation_requested",
      title: "Table 06 · Guest's party is requesting access.",
      body: null,
      created_at: new Date().toISOString(),
      read_at: null,
    }];
    useStaffMock.mockReturnValue(state);
    render(<Shell><div>Workspace content</div></Shell>);

    expect(screen.getByRole("link", { name: /Sessions.*New request/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("Table 06 · Guest's party is requesting access.")).toBeTruthy();
    expect(state.markNotificationsRead).toHaveBeenCalledTimes(1);
  });
});
