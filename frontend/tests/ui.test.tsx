import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button, Empty, ErrorNote } from "@/components/ui";
import { Progress } from "@/components/customer/order-status";
import { BillView } from "@/components/customer/bill-view";

describe("components", () => {
  it("disables a button while loading", () => { render(<Button loading>Place order</Button>); expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true); cleanup(); });
  it("fires clicks", () => { const f = vi.fn(); render(<Button onClick={f}>Go</Button>); fireEvent.click(screen.getByText("Go")); expect(f).toHaveBeenCalledOnce(); cleanup(); });
  it("shows empty and error states", () => { render(<><Empty title="Your cart is empty" /><ErrorNote error={{ message: "Boom" }} /></>); expect(screen.getByText("Your cart is empty")).toBeTruthy(); expect(screen.getByRole("alert").textContent).toContain("Boom"); cleanup(); });
  it("announces order progress", () => { render(<Progress status="preparing" />); expect(screen.getByLabelText("Order status: Preparing")).toBeTruthy(); cleanup(); });
  it("renders a consolidated bill with taxes and total", () => {
    render(<BillView bill={{ restaurant_name: "The Grand Kitchen", table_number: 5, orders: ["T05-001"], subtotal: "800.00", discount: "0.00", service_charge: "40.00", tax: "42.00", total: "882.00", amount_paid: "0.00", amount_due: "882.00",
      items: [{ order_number: "T05-001", name: "Veg Burger", quantity: 2, unit_price: "190.00", line_total: "380.00" }] }} />);
    expect(screen.getByText("The Grand Kitchen")).toBeTruthy(); expect(screen.getByText(/Service charge/)).toBeTruthy(); expect(screen.getAllByText(/882\.00/).length).toBeGreaterThan(0); cleanup();
  });
});
