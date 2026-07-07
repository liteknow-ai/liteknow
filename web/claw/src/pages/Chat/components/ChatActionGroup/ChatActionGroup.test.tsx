import { describe, it, expect, vi } from "vitest";
import { renderWithProviders } from "@/test/common_setup";

// Mock react-window to avoid import errors in mocked ChatSessionDrawer
vi.mock("react-window", () => ({
  FixedSizeList: ({ children, itemData, itemCount }: any) => {
    const Row = children;
    return (
      <>
        {Array.from({ length: itemCount }, (_, i) => (
          <Row key={i} index={i} style={{}} data={itemData} />
        ))}
      </>
    );
  },
}));

vi.mock("../../ChatSearchPanel", () => ({ default: () => null }));
vi.mock("../../ChatSessionDrawer", () => ({ default: () => null }));

import ChatActionGroup from "./index";

describe("ChatActionGroup", () => {
  it("renders without crash", () => {
    expect(() => renderWithProviders(<ChatActionGroup />)).not.toThrow();
  });

  it("renders right sidebar icon button when onToggleRightSidebar is provided", () => {
    renderWithProviders(<ChatActionGroup onToggleRightSidebar={() => {}} />);
    expect(
      document.querySelector('[data-icon="MenuUnfoldOutlined"]'),
    ).toBeInTheDocument();
  });

  it("does not render right sidebar icon button in simple mode (no onToggleRightSidebar)", () => {
    renderWithProviders(<ChatActionGroup />);
    expect(
      document.querySelector('[data-icon="MenuUnfoldOutlined"]'),
    ).not.toBeInTheDocument();
  });

  it("renders search icon button", () => {
    renderWithProviders(<ChatActionGroup />);
    expect(
      document.querySelector('[data-icon="SparkSearchLine"]'),
    ).toBeInTheDocument();
  });
});
