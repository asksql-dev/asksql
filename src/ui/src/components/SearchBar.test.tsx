import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SearchBar } from "./SearchBar.tsx";

describe("SearchBar", () => {
  it("renders textarea and search button", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByLabelText("Search")).toBeInTheDocument();
  });

  it("displays default placeholder", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);
    expect(screen.getByPlaceholderText("Ask your data in plain English...")).toBeInTheDocument();
  });

  it("displays custom placeholder", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} placeholder="Custom..." />);
    expect(screen.getByPlaceholderText("Custom...")).toBeInTheDocument();
  });

  it("disables submit when input < 3 chars", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);
    const button = screen.getByLabelText("Search");
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ab" } });
    expect(button).toBeDisabled();
  });

  it("enables submit when input >= 3 chars", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "abc" } });
    expect(screen.getByLabelText("Search")).not.toBeDisabled();
  });

  it("calls onSubmit with trimmed value on button click", () => {
    const onSubmit = vi.fn();
    render(<SearchBar onSubmit={onSubmit} isLoading={false} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  show customers  " } });
    fireEvent.click(screen.getByLabelText("Search"));

    expect(onSubmit).toHaveBeenCalledWith("show customers");
  });

  it("calls onSubmit on Enter key", () => {
    const onSubmit = vi.fn();
    render(<SearchBar onSubmit={onSubmit} isLoading={false} />);

    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "show customers" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledWith("show customers");
  });

  it("does NOT submit on Shift+Enter", () => {
    const onSubmit = vi.fn();
    render(<SearchBar onSubmit={onSubmit} isLoading={false} />);

    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "show customers" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("clears input on Escape key", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);

    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "some text" } });
    fireEvent.keyDown(textarea, { key: "Escape" });

    expect(textarea).toHaveValue("");
  });

  it("disables textarea when loading", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={true} />);
    expect(screen.getByRole("textbox")).toBeDisabled();
  });

  it("does not submit when loading", () => {
    const onSubmit = vi.fn();
    render(<SearchBar onSubmit={onSubmit} isLoading={true} />);

    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "show customers" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows clear button when input has value", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);

    expect(screen.queryByLabelText("Clear")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "test" } });
    expect(screen.getByLabelText("Clear")).toBeInTheDocument();
  });

  it("clears input when clear button is clicked", () => {
    render(<SearchBar onSubmit={vi.fn()} isLoading={false} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "test" } });
    fireEvent.click(screen.getByLabelText("Clear"));

    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});
