import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnlineStore } from "@/components/customer/online-store";
import { ToastProvider } from "@/components/ui";

const { requestMock, customerRequestMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  customerRequestMock: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ request: requestMock }));
vi.mock("@/lib/customer", () => ({
  customerRequest: customerRequestMock,
  loadCustomer: () => null,
  RESTAURANT_SLUG: "the-grand-kitchen",
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  requestMock.mockReset();
  customerRequestMock.mockReset();
});

describe("separate online customer ordering", () => {
  it("browses dishes and offers pickup or delivery without requiring a table session", async () => {
    requestMock.mockImplementation((path: string) => Promise.resolve(path === "/customer/restaurant"
      ? { name: "The Grand Kitchen", slug: "the-grand-kitchen" }
      : { items: [{ id: "dish-1", name: "Veg Burger", price: "120.00", available: true, variants: [], addons: [] }] }));
    const queryClient = new QueryClient();
    render(<QueryClientProvider client={queryClient}><ToastProvider><OnlineStore /></ToastProvider></QueryClientProvider>);

    expect(await screen.findByText("The Grand Kitchen")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: /Review order/ }));

    expect(screen.getByText("1 item")).toBeTruthy();
    const delivery = screen.getByRole("button", { name: "delivery" });
    fireEvent.click(delivery);
    expect(screen.getByLabelText("Delivery address")).toBeTruthy();
    expect(customerRequestMock).not.toHaveBeenCalled();
    queryClient.clear();
  });

  it("shows a closed status and prevents adding items or reviewing an order", async () => {
    requestMock.mockImplementation((path: string) => Promise.resolve(path === "/customer/restaurant"
      ? {
          name: "The Grand Kitchen",
          slug: "the-grand-kitchen",
          online_order_status: { status: "closed", is_open: false, message: "Closed now. Check back during opening hours." },
        }
      : { items: [{ id: "dish-1", name: "Veg Burger", price: "120.00", available: true, variants: [], addons: [] }] }));
    const queryClient = new QueryClient();
    render(<QueryClientProvider client={queryClient}><ToastProvider><OnlineStore /></ToastProvider></QueryClientProvider>);

    expect(await screen.findByText("Closed now. Check back during opening hours.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Closed" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: /Review order/ })).toHaveProperty("disabled", true);
    expect(screen.getByText("0 items")).toBeTruthy();
    queryClient.clear();
  });
});
