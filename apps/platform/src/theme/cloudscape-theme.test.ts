import { tokens } from "@zerverless/brand";
import { beforeEach, describe, expect, it, vi } from "vitest";

const applyThemeMock = vi.fn();
const applyModeMock = vi.fn();
const applyDensityMock = vi.fn();

vi.mock("@cloudscape-design/components/theming", () => ({
  applyTheme: applyThemeMock,
}));

vi.mock("@cloudscape-design/global-styles", () => ({
  applyMode: applyModeMock,
  applyDensity: applyDensityMock,
  Mode: { Light: "light", Dark: "dark" },
  Density: { Comfortable: "comfortable", Compact: "compact" },
}));

describe("initializeCloudscapeTheme", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps the brand's primary color and Inter onto Cloudscape's theme tokens", async () => {
    const { initializeCloudscapeTheme } = await import("./cloudscape-theme");

    initializeCloudscapeTheme();

    expect(applyThemeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: expect.objectContaining({
          tokens: expect.objectContaining({
            colorTextAccent: tokens.primary,
            colorBackgroundButtonPrimaryDefault: tokens.primary,
            colorBackgroundButtonPrimaryHover: tokens.primaryHover,
            colorTextButtonPrimaryDefault: tokens.primaryForeground,
            fontFamilyBase: expect.stringContaining("Inter") as unknown as string,
          }) as unknown,
        }) as unknown,
      }),
    );
  });

  it("stays in light mode — brand tokens have no dark-mode variant", async () => {
    const { initializeCloudscapeTheme } = await import("./cloudscape-theme");

    initializeCloudscapeTheme();

    expect(applyModeMock).toHaveBeenCalledWith("light");
  });

  it("squares off structural corners and replaces Cloudscape's default blue accent with brand red", async () => {
    const { initializeCloudscapeTheme } = await import("./cloudscape-theme");

    initializeCloudscapeTheme();

    expect(applyThemeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: expect.objectContaining({
          tokens: expect.objectContaining({
            borderRadiusButton: "0px",
            borderRadiusContainer: "0px",
            borderRadiusInput: "0px",
            colorBorderButtonNormalDefault: tokens.primary,
            colorTextLinkDefault: tokens.primary,
            colorBorderItemFocused: tokens.primary,
          }) as unknown,
        }) as unknown,
      }),
    );
  });
});
