/**
 * B19 - Database connection caching
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

describe("B19 - connectDB", () => {
  let originalReadyState;
  let originalDbUrl;

  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    originalReadyState = mongoose.connection.readyState;
    originalDbUrl = process.env.DB_URL;
    mongoose.connection.readyState = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mongoose.connection.readyState = originalReadyState;
    if (originalDbUrl === undefined) {
      delete process.env.DB_URL;
    } else {
      process.env.DB_URL = originalDbUrl;
    }
  });

  it("throws when DB_URL is missing", async () => {
    delete process.env.DB_URL;
    const { connectDB } = await import("../config/db.js");

    await expect(connectDB()).rejects.toThrow("DB_URL is not configured");
  });

  it("returns the existing connection when already connected", async () => {
    mongoose.connection.readyState = 1;
    const connectSpy = vi.spyOn(mongoose, "connect");
    const { connectDB } = await import("../config/db.js");

    await expect(connectDB()).resolves.toBe(mongoose.connection);
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it("reuses one promise for concurrent calls", async () => {
    process.env.DB_URL = "mongodb://127.0.0.1:27017/test";
    const connection = { connection: { host: "test-host" } };
    const connectSpy = vi.spyOn(mongoose, "connect").mockResolvedValue(connection);
    const { connectDB } = await import("../config/db.js");

    const first = connectDB();
    const second = connectDB();

    await expect(first).resolves.toBe(connection.connection);
    await expect(second).resolves.toBe(connection.connection);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("resets the cached promise after a failed connection", async () => {
    process.env.DB_URL = "mongodb://127.0.0.1:27017/test";
    vi.spyOn(mongoose, "connect").mockRejectedValueOnce(new Error("first failure"));
    const { connectDB } = await import("../config/db.js");

    await expect(connectDB()).rejects.toThrow("first failure");

    const connection = { connection: { host: "retry-host" } };
    vi.spyOn(mongoose, "connect").mockResolvedValueOnce(connection);
    await expect(connectDB()).resolves.toBe(connection.connection);
  });
});
