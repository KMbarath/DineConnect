import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentsList } from "@/components/staff/ops";

const { useStaffMock } = vi.hoisted(() => ({ useStaffMock: vi.fn() }));

vi.mock("@/lib/staff", () => ({ useStaff: useStaffMock }));

afterEach(() => {
  cleanup();
  useStaffMock.mockReset();
});

describe("payment bill history", () => {
  it("opens the historical bill associated with a payment", async () => {
    const api = vi.fn((path: string) => {
      if (path === "/staff/payments") {
        return Promise.resolve({
          data: [{
            id: "payment-1",
            table_number: 1,
            host_name: "Asha",
            provider: "razorpay",
            method: "upi",
            amount: "250.00",
            refunded: "0.00",
            status: "captured",
            created_at: "2026-12-19T10:00:00Z",
            captured_at: "2026-12-19T10:01:00Z",
            failure_reason: null,
          }],
        });
      }

      return Promise.resolve({
        id: "payment-1",
        bill: {
          restaurant_name: "The Grand Kitchen",
          table_number: 1,
          orders: ["T01-001"],
          subtotal: "250.00",
          discount: "0.00",
          service_charge: "0.00",
          tax: "0.00",
          total: "250.00",
          amount_paid: "250.00",
          amount_due: "0.00",
          status: "paid",
          receipt_number: "RCT-20261219-T01-ABC123",
          items: [{ name: "Veg Burger", quantity: 1, unit_price: "250.00", line_total: "250.00", order_number: "T01-001" }],
        },
      });
    });
    useStaffMock.mockReturnValue({ api, can: (...roles: string[]) => roles.includes("owner") });
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <PaymentsList />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "View bill" }));

    expect(await screen.findByRole("dialog", { name: "Bill · RCT-20261219-T01-ABC123" })).toBeTruthy();
    expect(screen.getByText("The Grand Kitchen")).toBeTruthy();
    expect(screen.getByText(/Veg Burger/)).toBeTruthy();
    expect(api).toHaveBeenCalledWith("/payments/payment-1");
    queryClient.clear();
  });
});
