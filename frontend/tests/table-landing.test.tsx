import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TableLanding from "@/app/(customer)/r/[slug]/table/[tableId]/page";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/api", () => ({
  request: requestMock,
}));

vi.mock("@/components/customer/session-context", () => ({
  useTable: () => ({
    slug: "the-grand-kitchen",
    tableId: "table-1",
    base: "/r/the-grand-kitchen/table/table-1",
    guest: { name: "Barath", guestId: "guest-1", sessionId: "session-1", token: "token" },
    ready: true,
  }),
}));

afterEach(() => {
  cleanup();
  requestMock.mockReset();
});

describe("customer table landing", () => {
  it("keeps dish previews off the table landing page while retaining the menu link", async () => {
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
});
