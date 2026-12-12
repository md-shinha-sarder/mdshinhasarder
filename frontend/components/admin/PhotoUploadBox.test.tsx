import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/admin/MediaPicker", () => ({
  MediaLibraryDialog: ({ open, onSelect }: { open: boolean; onSelect: (url: string) => void }) =>
    open ? (
      <button type="button" onClick={() => onSelect("/images/library-photo.jpg")}>
        Select library photo
      </button>
    ) : null,
}));

import { PhotoUploadBox } from "./PhotoUploadBox";

describe("PhotoUploadBox image library", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("applies the selected image path to the post or page form", () => {
    const onApply = vi.fn();
    act(() => root.render(<PhotoUploadBox onApply={onApply} />));

    const buttons = () => Array.from(container.querySelectorAll("button"));
    act(() => buttons().find((button) => button.textContent?.includes("Choose from Library"))?.click());
    act(() => buttons().find((button) => button.textContent?.includes("Select library photo"))?.click());

    expect(onApply).toHaveBeenCalledWith("/images/library-photo.jpg");
  });
});
