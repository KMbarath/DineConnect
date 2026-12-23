import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KitchenBoard } from "@/components/staff/orders";
import { ToastProvider } from "@/components/ui";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/staff", () => ({
  useStaff: () => ({ api: apiMock, me: { role: "kitchen" } }),
}));

afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe("kitchen online order queue", () => {
  it("shows online orders and lets kitchen staff advance them to preparation", async () => {
    const order = {
      id: "online-order-1",
      order_number: "ON-123456789ABC",
      fulfillment: "pickup",
      status: "new",
      customer_name: "Online Customer",
      note: null,
      created_at: new Date().toISOString(),
      items: [{ id: "line-1", name: "Veg Burger", quantity: 2, variant_name: null, addons: [], instructions: "No onion" }],
    };
    apiMock.mockImplementation((path: string, options?: { method?: string; body?: { status: string } }) => {
      if (path === "/staff/orders?active_only=true&page_size=200") return Promise.resolve({ data: [] });
      if (path === "/staff/kitchen/online-orders") return Promise.resolve({ data: [order] });
      if (path === `/staff/kitchen/online-orders/${order.id}` && options?.method === "PATCH") {
        order.status = options.body?.status || order.status;
        return Promise.resolve(order);
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider><KitchenBoard /></ToastProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("tab", { name: "Online orders" }));
    expect(await screen.findByText("#ON-123456789ABC")).toBeTruthy();
    expect(screen.getByText(/Veg Burger/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept order" }));

    await waitFor(() => expect(apiMock.mock.calls.some(([path, options]) =>
      path === `/staff/kitchen/online-orders/${order.id}` &&
      JSON.stringify(options) === JSON.stringify({ method: "PATCH", body: { status: "accepted" } }),
    )).toBe(true));
    expect(await screen.findByRole("region", { name: "Accepted" })).toBeTruthy();
    queryClient.clear();
  });
});
