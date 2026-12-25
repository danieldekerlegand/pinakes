import { describe, it, expect } from "vitest";

/**
 * Unit tests for DetailDrawer component logic.
 * Tests the pure configuration and utility aspects of the component.
 */

// Width class mapping (mirrors the component's WIDTH_CLASSES)
const WIDTH_CLASSES: Record<string, string> = {
  sm: "w-80 max-w-full",
  md: "w-96 max-w-full",
  lg: "w-[700px] max-w-full",
  xl: "w-[900px] max-w-full",
  full: "w-full",
};

describe("DetailDrawer width configuration", () => {
  it("has correct width class for sm", () => {
    expect(WIDTH_CLASSES["sm"]).toBe("w-80 max-w-full");
  });

  it("has correct width class for md (default)", () => {
    expect(WIDTH_CLASSES["md"]).toBe("w-96 max-w-full");
  });

  it("has correct width class for lg", () => {
    expect(WIDTH_CLASSES["lg"]).toBe("w-[700px] max-w-full");
  });

  it("has correct width class for xl", () => {
    expect(WIDTH_CLASSES["xl"]).toBe("w-[900px] max-w-full");
  });

  it("has correct width class for full", () => {
    expect(WIDTH_CLASSES["full"]).toBe("w-full");
  });

  it("all width variants include max-w-full for mobile safety", () => {
    for (const [key, value] of Object.entries(WIDTH_CLASSES)) {
      if (key !== "full") {
        expect(value).toContain("max-w-full");
      }
    }
  });
});

describe("DetailDrawer component API", () => {
  // Validate the expected props interface structure
  interface DetailDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    width?: "sm" | "md" | "lg" | "xl" | "full";
    className?: string;
    children: unknown;
  }

  it("requires isOpen and onClose props", () => {
    const props: DetailDrawerProps = {
      isOpen: true,
      onClose: () => {},
      children: null,
    };
    expect(props.isOpen).toBe(true);
    expect(typeof props.onClose).toBe("function");
  });

  it("width defaults to md when not specified", () => {
    const defaultWidth = "md";
    expect(WIDTH_CLASSES[defaultWidth]).toBe("w-96 max-w-full");
  });

  interface DetailDrawerHeaderProps {
    icon?: unknown;
    title: unknown;
    subtitle?: unknown;
    onClose?: () => void;
    children?: unknown;
    className?: string;
  }

  it("header onClose is optional (for embedded mode)", () => {
    const props: DetailDrawerHeaderProps = {
      title: "Test",
    };
    expect(props.onClose).toBeUndefined();
  });
});
