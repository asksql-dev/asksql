import { describe, it, expect, beforeEach } from "vitest";
import { detectConnectorType } from "./registry.js";

describe("detectConnectorType", () => {
  it("detects postgresql:// ", () => {
    expect(detectConnectorType("postgresql://user:pass@host:5432/db")).toBe("postgresql");
  });

  it("detects postgres:// (short form)", () => {
    expect(detectConnectorType("postgres://user:pass@host:5432/db")).toBe("postgresql");
  });

  it("detects mysql://", () => {
    expect(detectConnectorType("mysql://user:pass@host:3306/db")).toBe("mysql");
  });

  it("detects oracle://", () => {
    expect(detectConnectorType("oracle://user:pass@host:1521/service")).toBe("oracle");
  });

  it("detects mssql://", () => {
    expect(detectConnectorType("mssql://user:pass@host:1433/db")).toBe("mssql");
  });

  it("detects sqlserver:// (alias)", () => {
    expect(detectConnectorType("sqlserver://user:pass@host:1433/db")).toBe("mssql");
  });

  it("detects bigquery://", () => {
    expect(detectConnectorType("bigquery://project-id?keyFile=/path/to/key.json")).toBe("bigquery");
  });

  it("detects snowflake://", () => {
    expect(detectConnectorType("snowflake://user:pass@account/db")).toBe("snowflake");
  });

  it("detects databricks://", () => {
    expect(detectConnectorType("databricks://token:dapi_xxx@host/sql/1.0/warehouses/wh")).toBe("databricks");
  });

  it("detects dremio://", () => {
    expect(detectConnectorType("dremio://token:pat@api.dremio.cloud/source")).toBe("dremio");
  });

  it("detects redshift://", () => {
    expect(detectConnectorType("redshift://user:pass@cluster.region.redshift.amazonaws.com:5439/db")).toBe("redshift");
  });

  it("detects teradata://", () => {
    expect(detectConnectorType("teradata://user:pass@host/db")).toBe("teradata");
  });

  it("detects redshift from .redshift.amazonaws.com hostname fallback", () => {
    // The hostname fallback catches any string containing .redshift.amazonaws.com
    expect(detectConnectorType("anything://user:pass@cluster.us-east-1.redshift.amazonaws.com:5439/db")).toBe("redshift");
  });

  it("postgres:// with redshift hostname matches postgresql first (order precedence)", () => {
    // postgres:// prefix matches before hostname fallback — use redshift:// for explicit Redshift
    expect(detectConnectorType("postgres://user:pass@cluster.us-east-1.redshift.amazonaws.com:5439/db")).toBe("postgresql");
  });

  it("returns null for unknown protocol", () => {
    expect(detectConnectorType("http://example.com")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(detectConnectorType("")).toBeNull();
  });

  it("is case-insensitive", () => {
    expect(detectConnectorType("POSTGRES://user:pass@host/db")).toBe("postgresql");
    expect(detectConnectorType("MySQL://user:pass@host/db")).toBe("mysql");
  });
});
