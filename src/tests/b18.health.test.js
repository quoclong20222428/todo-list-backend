/**
 * B18 - Health check endpoint
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import * as dbModule from "../config/db.js";
import {
  clearTasks,
  connectTestDB,
  createTestApp,
  disconnectTestDB,
} from "./helpers/createTestApp.js";

let app;
let connectSpy;
let originalReadyState;
let originalDbDescriptor;

beforeAll(async () => {
  await connectTestDB();
  app = createTestApp();
  originalReadyState = mongoose.connection.readyState;
  originalDbDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, "db");
});

beforeEach(async () => {
  await clearTasks();
  vi.restoreAllMocks();
  mongoose.connection.readyState = 1;
  if (originalDbDescriptor) {
    Object.defineProperty(mongoose.connection, "db", originalDbDescriptor);
  } else {
    delete mongoose.connection.db;
  }
  connectSpy = vi.spyOn(dbModule, "connectDB").mockResolvedValue(mongoose.connection);
});

afterAll(async () => {
  vi.restoreAllMocks();
  mongoose.connection.readyState = originalReadyState;
  if (originalDbDescriptor) {
    Object.defineProperty(mongoose.connection, "db", originalDbDescriptor);
  } else {
    delete mongoose.connection.db;
  }
  await disconnectTestDB();
});

describe("B18-1 - Healthy database", () => {
  it("returns 200 when connected and ping succeeds", async () => {
    const pingSpy = vi.spyOn(mongoose.connection.db, "command").mockResolvedValue({ ok: 1 });

    const response = await request(app).get("/health/db");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", database: "connected" });
    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(pingSpy).toHaveBeenCalledWith({ ping: 1 });
  });
});

describe("B18-2 - Unavailable database", () => {
  it("returns 503 when readyState is not connected", async () => {
    mongoose.connection.readyState = 2;

    const response = await request(app).get("/health/db");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error", database: "disconnected" });
  });

  it("returns 503 when the connection object has no db handle", async () => {
    Object.defineProperty(mongoose.connection, "db", {
      configurable: true,
      value: null,
    });

    const response = await request(app).get("/health/db");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error", database: "disconnected" });
  });

  it("returns 503 when connectDB throws", async () => {
    connectSpy.mockRejectedValue(new Error("database unavailable"));

    const response = await request(app).get("/health/db");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error", database: "disconnected" });
  });

  it("returns 503 when the ping promise rejects", async () => {
    vi.spyOn(mongoose.connection.db, "command").mockRejectedValue(new Error("ping failed"));

    const response = await request(app).get("/health/db");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error", database: "disconnected" });
  });
});
