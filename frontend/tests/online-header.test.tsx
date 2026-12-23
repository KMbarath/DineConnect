import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnlineHeader } from "@/components/customer/online-header";

const { routerMock, saveCustomerMock } = vi.hoisted(() => ({
  routerMock: { push: vi.fn(), replace: vi.fn() },
  saveCustomerMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("@/lib/customer", () => ({
  loadCustomer: () => ({ customer: { full_name: "Online Customer" } }),
  saveCustomer: saveCustomerMock,
}));

afterEach(() => {
  cleanup();
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  saveCustomerMock.mockReset();
});

describe("customer sign out", () => {
  it("clears the customer session and replaces history with the public home page", async () => {
    render(<OnlineHeader />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));

    expect(saveCustomerMock).toHaveBeenCalledWith(null);
    expect(routerMock.replace).toHaveBeenCalledWith("/");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull());
  });
});
