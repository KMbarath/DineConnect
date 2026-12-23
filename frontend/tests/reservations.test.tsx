import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReservationsPage } from "@/components/customer/reservations";
import { ToastProvider } from "@/components/ui";

const { requestMock, customerRequestMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  customerRequestMock: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ request: requestMock }));
vi.mock("@/lib/customer", () => ({
  customerRequest: customerRequestMock,
  loadCustomer: () => ({ customer: { id: "customer-1", full_name: "Online Customer", email: "customer@example.com", phone: "" } }),
}));

afterEach(() => {
  cleanup();
  requestMock.mockReset();
  customerRequestMock.mockReset();
});

describe("customer reservations", () => {
  it("explains when reminders are not configured and prevents unusable bookings", async () => {
    requestMock.mockResolvedValue({ reservation_reminders_enabled: false });
    customerRequestMock.mockResolvedValue({ data: [] });
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider><ReservationsPage /></ToastProvider>
      </QueryClientProvider>,
    );

    const notice = await screen.findByRole("status");
    expect(notice.textContent).toMatch(/email reminders are not configured/i);
    expect((screen.getByRole("button", { name: "Reserve table" }) as HTMLButtonElement).disabled).toBe(true);
    queryClient.clear();
  });
});
