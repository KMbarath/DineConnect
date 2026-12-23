import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { StaffManager } from "@/components/staff/manage";
import { ToastProvider } from "@/components/ui";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/staff", () => ({
  useStaff: () => ({
    api: apiMock,
    me: { id: "manager-user", role: "manager", is_super_admin: false },
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  apiMock.mockReset();
});

describe("role and landing workflows", () => {
  it("keeps the owner role fixed and does not offer it for staff accounts", async () => {
    apiMock.mockResolvedValue({
      data: [{
        id: "owner-membership",
        user_id: "owner-user",
        role: "owner",
        full_name: "Restaurant Owner",
        email: "owner@example.com",
        is_active: true,
      }],
    });
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider><StaffManager /></ToastProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Owner")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Role for Restaurant Owner" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Disable" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset password" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add staff member" }));
    const roleSelector = screen.getByRole("combobox", { name: "Role" });
    expect(within(roleSelector).queryByRole("option", { name: "owner" })).toBeNull();
    queryClient.clear();
  });

  it("requires confirmation and deletes a staff account", async () => {
    apiMock.mockImplementation((path: string) => Promise.resolve(path === "/manage/staff" ? {
      data: [{
        id: "staff-membership",
        user_id: "waiter-user",
        role: "waiter",
        full_name: "Wendy Waiter",
        email: "waiter@example.com",
        is_active: true,
      }],
    } : undefined));
    const queryClient = new QueryClient();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider><StaffManager /></ToastProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Delete Wendy Waiter" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/manage/staff/staff-membership", { method: "DELETE" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Their access will end immediately"));
    confirm.mockRestore();
    queryClient.clear();
  });

  it("lets visitors choose customer or restaurant account access", () => {
    vi.stubEnv("DEMO_TABLE_URL", "");
    render(<Home />);

    expect(screen.getByRole("heading", { name: "How would you like to continue?" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/customer/login");
    expect(screen.getByRole("link", { name: /Sign up/ }).getAttribute("href")).toBe("/customer/signup");
    expect(screen.getByRole("link", { name: /Restaurant sign in/ }).getAttribute("href")).toBe("/staff/login");
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("href")).toBe("/staff/signup");
    expect(screen.getByText(/Create a restaurant workspace or sign in/)).toBeTruthy();
    expect(screen.getByText(/Dine-in ordering is a separate flow/)).toBeTruthy();
  });

  it("links to a configured demo table when available", () => {
    vi.stubEnv("DEMO_TABLE_URL", "/r/demo/table/demo-id?q=demo-token");
    render(<Home />);

    expect(screen.getByRole("link", { name: /Try demo table/ }).getAttribute("href")).toBe("/r/demo/table/demo-id?q=demo-token");
  });
});
