import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { connectTestDB, disconnectTestDB } from "./helpers/createTestApp.js";

const environmentKeys = ["FRONTEND_URL", "PORT", "VERCEL"];
let originalEnvironment;
let testEnvironment;
let app;
let createApp;
let startServer;
let listenSpy;
let logSpy;
let wasConnected;

function setEnvironment(name, value) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function captureEnvironment() {
  return Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]])
  );
}

function restoreEnvironment(environment) {
  for (const key of environmentKeys) {
    setEnvironment(key, environment[key]);
  }
}

describe("B22 - production server configuration coverage", () => {
  beforeAll(async () => {
    originalEnvironment = captureEnvironment();
    setEnvironment("FRONTEND_URL", undefined);
    setEnvironment("PORT", undefined);
    setEnvironment("VERCEL", "1");

    vi.resetModules();
    if (mongoose.modelNames().includes("Task")) {
      mongoose.deleteModel("Task");
    }
    const { default: taskRouter } = await vi.importActual(
      "../routes/tasksRouter.js"
    );
    wasConnected = mongoose.connection.readyState !== 0;
    await connectTestDB();

    vi.doMock("dotenv", () => ({ default: { config: vi.fn() } }));
    vi.doMock("../config/db.js", () => ({
      connectDB: vi.fn().mockResolvedValue(undefined),
    }));
    vi.doMock("@clerk/express", () => ({
      requireAuth: () => (req, res, next) => {
        if (!req.headers.authorization) {
          return res.status(401).json({ message: "Unauthenticated" });
        }
        req.auth = {
          userId: req.headers["x-test-user-id"] || "server-test-user",
        };
        next();
      },
    }));
    vi.doMock("../routes/tasksRouter.js", () => ({ default: taskRouter }));

    const server = await import("../server.js");
    app = server.default;
    createApp = server.createApp;
    startServer = server.startServer;
    listenSpy = vi.spyOn(app, "listen").mockImplementation((_port, callback) => {
      if (typeof callback === "function") callback();
      return {};
    });

    restoreEnvironment(originalEnvironment);
  });

  beforeEach(() => {
    testEnvironment = captureEnvironment();
    listenSpy.mockClear();
  });

  afterEach(() => {
    if (logSpy) {
      logSpy.mockRestore();
      logSpy = undefined;
    }
    restoreEnvironment(testEnvironment);
  });

  afterAll(async () => {
    if (!wasConnected) {
      await disconnectTestDB();
    }

    vi.doUnmock("dotenv");
    vi.doUnmock("../config/db.js");
    vi.doUnmock("@clerk/express");
    vi.doUnmock("../routes/tasksRouter.js");
    if (mongoose.modelNames().includes("Task")) {
      mongoose.deleteModel("Task");
    }
    vi.resetModules();
    restoreEnvironment(originalEnvironment);
  });

  it("allows the default localhost origin when FRONTEND_URL is undefined", async () => {
    setEnvironment("FRONTEND_URL", undefined);

    const response = await request(app)
      .get("/")
      .set("Origin", "http://localhost:5173");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173"
    );
  });

  it("uses a configured FRONTEND_URL", async () => {
    const frontendUrl = "https://frontend.example.test";
    setEnvironment("FRONTEND_URL", frontendUrl);
    const configuredApp = createApp();

    const response = await request(configuredApp)
      .get("/")
      .set("Origin", frontendUrl);

    expect(response.headers["access-control-allow-origin"]).toBe(frontendUrl);
  });

  it("applies Clerk authentication to the real task router", async () => {
    const unauthenticatedResponse = await request(app).get("/api/tasks");
    expect(unauthenticatedResponse.status).toBe(401);

    const authenticatedResponse = await request(app)
      .get("/api/tasks")
      .set("Authorization", "Bearer test-token")
      .set("X-Test-User-Id", "b22-authenticated-user");

    expect(authenticatedResponse.status).toBe(200);
    expect(authenticatedResponse.body).toEqual(
      expect.objectContaining({
        tasks: expect.any(Array),
        pendingCount: expect.any(Number),
        inProgressCount: expect.any(Number),
        completedCount: expect.any(Number),
      })
    );
  });

  it("starts on the configured port and executes the startup callback", () => {
    setEnvironment("PORT", "4317");
    setEnvironment("VERCEL", undefined);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    startServer();

    expect(listenSpy).toHaveBeenCalledTimes(1);
    expect(listenSpy).toHaveBeenCalledWith("4317", expect.any(Function));
    expect(logSpy).toHaveBeenCalledWith("API listening on port 4317");
  });

  it("starts on port 3000 when PORT is undefined", () => {
    setEnvironment("PORT", undefined);
    setEnvironment("VERCEL", undefined);

    startServer();

    expect(listenSpy).toHaveBeenCalledTimes(1);
    expect(listenSpy).toHaveBeenCalledWith(3000, expect.any(Function));
  });

  it("does not start a local listener when VERCEL is enabled", () => {
    setEnvironment("VERCEL", "1");

    startServer();

    expect(listenSpy).not.toHaveBeenCalled();
  });
});
