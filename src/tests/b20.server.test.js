/**
 * B20 - Server wiring
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";

describe("B20 - server wiring", () => {
  let app;
  let connectDB;

  beforeAll(async () => {
    process.env.VERCEL = "1";
    vi.doMock("../config/db.js", () => ({ connectDB: vi.fn() }));
    vi.doMock("@clerk/express", () => ({
      requireAuth: () => (_req, _res, next) => next(),
    }));
    vi.doMock("../routes/tasksRouter.js", async () => {
      const express = (await import("express")).default;
      return { default: express.Router() };
    });
    vi.doMock("../routes/health.js", async () => {
      const express = (await import("express")).default;
      const router = express.Router();
      router.get("/db", (_req, res) => res.status(503).json({
        status: "error",
        database: "disconnected",
      }));
      return { default: router };
    });
    const dbModule = await import("../config/db.js");
    connectDB = dbModule.connectDB;
    const module = await import("../server.js");
    app = module.default;
  });

  beforeEach(() => {
    connectDB.mockReset();
    connectDB.mockResolvedValue({});
  });

  afterAll(() => {
    vi.doUnmock("../config/db.js");
    vi.doUnmock("@clerk/express");
    vi.doUnmock("../routes/tasksRouter.js");
    vi.doUnmock("../routes/health.js");
    delete process.env.VERCEL;
  });

  it("returns the API running message at root and applies CORS", async () => {
    const response = await request(app).get("/").set("Origin", "http://localhost:5173");

    expect(response.status).toBe(200);
    expect(response.text).toBe("API is running...");
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
  });

  it("continues to mounted routes after connectDB succeeds", async () => {
    mongoose.connection.readyState = 0;

    const response = await request(app).get("/health/db");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error", database: "disconnected" });
    expect(connectDB).toHaveBeenCalled();
  });

  it("passes connectDB failures to next(error)", async () => {
    connectDB.mockRejectedValue(new Error("Mongo unavailable"));

    const response = await request(app).get("/");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({});
  });
});
