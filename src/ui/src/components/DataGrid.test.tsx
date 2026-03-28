import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DataGrid } from "./DataGrid.tsx";

const sampleColumns = [
  { name: "id", type: "int" },
  { name: "customer_name", type: "varchar" },
  { name: "total_amount", type: "numeric" },
];

const sampleRows = [
  { id: 1, customer_name: "Alice", total_amount: 1500 },
  { id: 2, customer_name: "Bob", total_amount: 2500 },
  { id: 3, customer_name: "Charlie", total_amount: 800 },
];

describe("DataGrid", () => {
  it("renders column headers", () => {
    render(<DataGrid rows={sampleRows} columns={sampleColumns} />);

    expect(screen.getByText("Id")).toBeInTheDocument();
    expect(screen.getByText("Customer Name")).toBeInTheDocument();
    expect(screen.getByText("Total Amount")).toBeInTheDocument();
  });

  it("renders row data", () => {
    render(<DataGrid rows={sampleRows} columns={sampleColumns} />);

    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("Charlie")).toBeInTheDocument();
  });

  it("formats currency columns", () => {
    render(<DataGrid rows={sampleRows} columns={sampleColumns} />);

    // total_amount matches "amount" pattern → currency format
    expect(screen.getByText("$1,500.00")).toBeInTheDocument();
    expect(screen.getByText("$2,500.00")).toBeInTheDocument();
  });

  it("renders null values as em dash", () => {
    const rows = [{ id: 1, customer_name: null, total_amount: null }];
    render(<DataGrid rows={rows} columns={sampleColumns} />);

    const dashes = screen.getAllByText("\u2014");
    expect(dashes.length).toBeGreaterThanOrEqual(2);
  });

  it("hides internal _target_ columns", () => {
    const columns = [
      ...sampleColumns,
      { name: "_target_score", type: "float" },
    ];
    const rows = [{ id: 1, customer_name: "Alice", total_amount: 100, _target_score: 0.9 }];

    render(<DataGrid rows={rows} columns={columns} />);

    expect(screen.queryByText("Target Score")).not.toBeInTheDocument();
  });

  it("shows pagination when rows exceed pageSize", () => {
    const manyRows = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      customer_name: `User ${i + 1}`,
      total_amount: 100,
    }));

    render(<DataGrid rows={manyRows} columns={sampleColumns} pageSize={10} />);

    expect(screen.getByText("Next")).toBeInTheDocument();
    expect(screen.getByText("Previous")).toBeInTheDocument();
    expect(screen.getByText("1-10 of 25")).toBeInTheDocument();
  });

  it("navigates to next page", () => {
    const manyRows = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      customer_name: `User ${i + 1}`,
      total_amount: 100,
    }));

    render(<DataGrid rows={manyRows} columns={sampleColumns} pageSize={10} />);

    fireEvent.click(screen.getByText("Next"));
    expect(screen.getByText("11-20 of 25")).toBeInTheDocument();
  });

  it("does not show pagination when rows fit in one page", () => {
    render(<DataGrid rows={sampleRows} columns={sampleColumns} pageSize={20} />);

    expect(screen.queryByText("Next")).not.toBeInTheDocument();
  });

  it("sorts columns on header click", () => {
    render(<DataGrid rows={sampleRows} columns={sampleColumns} />);

    // Click customer_name header to sort
    fireEvent.click(screen.getByText("Customer Name"));

    // After ascending sort, Alice should come first
    const cells = screen.getAllByRole("cell");
    const nameIndex = 1; // second column
    expect(cells[nameIndex]).toHaveTextContent("Alice");
  });
});
