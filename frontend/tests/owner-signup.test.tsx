import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OwnerSignup from "@/app/staff/signup/page";

const { requestMock, saveStaffMock, replaceMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  saveStaffMock: vi.fn(),
  replaceMock: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  request: requestMock,
  saveStaff: saveStaffMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

afterEach(() => {
  cleanup();
  requestMock.mockReset();
  saveStaffMock.mockReset();
  replaceMock.mockReset();
});

describe("restaurant owner signup", () => {
  it("creates the restaurant account and signs the owner into its workspace", async () => {
    requestMock.mockResolvedValue({
      access_token: "access",
      refresh_token: "refresh",
      user: { memberships: [{ restaurant_id: "restaurant-1" }] },
    });
    render(<OwnerSignup />);

    fireEvent.change(screen.getByLabelText("Restaurant name"), { target: { value: "Harbor Bistro" } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex Owner" } });
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "alex@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StrongPass123" } });
    fireEvent.change(screen.getByLabelText(/FSSAI license/), { target: { value: "12345678901234" } });
    fireEvent.change(screen.getByLabelText("GSTIN"), { target: { value: "22aaaaa0000a1z5" } });
    fireEvent.click(screen.getByRole("button", { name: "Create restaurant account" }));

    await waitFor(() => expect(requestMock).toHaveBeenCalledWith("/auth/owner-signup", {
      method: "POST",
      body: {
        restaurant_name: "Harbor Bistro",
        slug: "harbor-bistro",
        owner_name: "Alex Owner",
        email: "alex@example.com",
        password: "StrongPass123",
        fssai_number: "12345678901234",
        gstin: "22AAAAA0000A1Z5",
      },
    }));
    expect(saveStaffMock).toHaveBeenCalledWith({
      access: "access",
      refresh: "refresh",
      restaurantId: "restaurant-1",
    });
    expect(replaceMock).toHaveBeenCalledWith("/staff/dashboard");
  });
});
