import type * as TanstackReactRouter from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof TanstackReactRouter>("@tanstack/react-router");
  return { ...actual, useNavigate: () => navigateMock };
});

const consumeStashedPkceMock = vi.fn();
const exchangeCodeForTokensMock = vi.fn();
vi.mock("../../auth/hosted-ui", () => ({
  consumeStashedPkce: consumeStashedPkceMock,
  exchangeCodeForTokens: exchangeCodeForTokensMock,
}));

const setSessionMock = vi.fn();
vi.mock("../../auth/session", () => ({
  setSession: setSessionMock,
}));

describe("AuthCallback", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    consumeStashedPkceMock.mockReset();
    exchangeCodeForTokensMock.mockReset();
    setSessionMock.mockReset();
  });

  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it("exchanges the code for a session and navigates home on success", async () => {
    window.history.pushState({}, "", "/auth/callback?code=auth-code&state=matching-state");
    consumeStashedPkceMock.mockReturnValue({ verifier: "verifier-value", state: "matching-state" });
    const session = {
      accessToken: "at",
      idToken: "it",
      expiresAt: Date.now() + 1000,
      refreshToken: null,
    };
    exchangeCodeForTokensMock.mockResolvedValue(session);

    const { AuthCallback } = await import("./callback");
    render(<AuthCallback />);

    await waitFor(() => {
      expect(exchangeCodeForTokensMock).toHaveBeenCalledWith("auth-code", "verifier-value");
    });
    expect(setSessionMock).toHaveBeenCalledWith(session);
    expect(navigateMock).toHaveBeenCalledWith({ to: "/" });
  });

  it("shows an error and never sets a session when the state doesn't match the stashed value", async () => {
    window.history.pushState({}, "", "/auth/callback?code=auth-code&state=wrong-state");
    consumeStashedPkceMock.mockReturnValue({ verifier: "verifier-value", state: "matching-state" });

    const { AuthCallback } = await import("./callback");
    render(<AuthCallback />);

    expect(await screen.findByText(/couldn't be verified/i)).toBeInTheDocument();
    expect(exchangeCodeForTokensMock).not.toHaveBeenCalled();
    expect(setSessionMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("shows an error when the token exchange itself fails", async () => {
    window.history.pushState({}, "", "/auth/callback?code=auth-code&state=matching-state");
    consumeStashedPkceMock.mockReturnValue({ verifier: "verifier-value", state: "matching-state" });
    exchangeCodeForTokensMock.mockRejectedValue(new Error("network error"));

    const { AuthCallback } = await import("./callback");
    render(<AuthCallback />);

    // "Sign-in failed" alone also matches the Alert's header — assert on the
    // content text specifically to avoid ambiguity between the two.
    expect(await screen.findByText(/please try signing in again/i)).toBeInTheDocument();
    expect(setSessionMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
