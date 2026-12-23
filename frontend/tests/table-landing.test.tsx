import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TableLanding from "@/app/(customer)/r/[slug]/table/[tableId]/page";
import { MenuView } from "@/components/menu/menu-view";

const { requestMock, routerPushMock, tableState } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  routerPushMock: vi.fn(),
  tableState: { guest: null as { name: string; guestId: string; sessionId: string; token: string } | null },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: routerPushMock }),
}));

vi.mock("@/lib/api", () => ({
  request: requestMock,
}));

vi.mock("@/components/customer/session-context", () => ({
  useTable: () => ({
    slug: "the-grand-kitchen",
    tableId: "table-1",
    base: "/r/the-grand-kitchen/table/table-1",
    guest: tableState.guest,
    ready: true,
  }),
}));

afterEach(() => {
  cleanup();
  requestMock.mockReset();
  routerPushMock.mockReset();
  tableState.guest = { name: "Barath", guestId: "guest-1", sessionId: "session-1", token: "token" };
});

describe("customer table landing", () => {
  it("keeps dish previews off the table landing page while retaining the menu link", async () => {
    tableState.guest = { name: "Barath", guestId: "guest-1", sessionId: "session-1", token: "token" };
    requestMock.mockResolvedValue({
      table: { number: 1 },
      restaurant: { name: "The Grand Kitchen", tagline: "Wood-fired. Slow-cooked. Shared." },
    });

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <TableLanding />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("link", { name: "Go to menu" })).toBeTruthy();
    expect(screen.queryByText("A taste of the menu")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Featured dishes" })).toBeNull();
    expect(screen.getByRole("link", { name: "Go to menu" }).getAttribute("href")).toBe("/r/the-grand-kitchen/table/table-1/menu");
    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(requestMock.mock.calls[0][0]).toMatch(/^\/tables\//);
    queryClient.clear();
  });

  it("shows private-order and join-code choices when there is no active table party", async () => {
    tableState.guest = null;
    requestMock.mockResolvedValue({
      table: { number: 1 },
      restaurant: { name: "The Grand Kitchen", tagline: "Wood-fired. Slow-cooked. Shared." },
    });

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <TableLanding />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("link", { name: "Start a private order" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Join a party with a code" })).toBeTruthy();
    queryClient.clear();
  });

  it("hides guest access prompts and opens private-order setup when guests tap Add", async () => {
    tableState.guest = null;
    requestMock.mockResolvedValue({
      items: [{
        id: "dish-1",
        name: "Cold Coffee",
        description: "Chilled coffee",
        price: "150",
        is_veg: true,
        is_bestseller: false,
        is_popular: false,
        spice_level: 0,
        prep_time_minutes: 6,
        available: true,
        variants: [],
        addons: [],
      }],
      categories: [],
      featured: [],
    });

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <MenuView />
      </QueryClientProvider>,
    );

    expect(screen.queryByText("Browsing as a guest")).toBeNull();
    expect(screen.queryByRole("link", { name: "Request access" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Add Cold Coffee" }));
    expect(routerPushMock).toHaveBeenCalledWith("/r/the-grand-kitchen/table/table-1/session/activate");
    queryClient.clear();
  });
});
