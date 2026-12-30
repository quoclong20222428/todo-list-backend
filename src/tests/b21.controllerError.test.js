/**
 * B21 - getAllTasks aggregation error
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import {
  clearTasks,
  connectTestDB,
  createTestApp,
  disconnectTestDB,
} from "./helpers/createTestApp.js";

let app;
const USER = "test-user-b21";

beforeAll(async () => {
  await connectTestDB();
  app = createTestApp();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await clearTasks();
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectTestDB();
});

describe("B21-1 - getAllTasks aggregation failure", () => {
  it("returns 500 with only the error message and does not expose task data", async () => {
    const Task = mongoose.model("Task");
    vi.spyOn(Task, "aggregate").mockRejectedValue(new Error("aggregation failed"));

    const response = await request(app)
      .get("/api/tasks")
      .set("X-Test-User-Id", USER);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: "aggregation failed" });
    expect(response.body).not.toHaveProperty("tasks");
  });
});
