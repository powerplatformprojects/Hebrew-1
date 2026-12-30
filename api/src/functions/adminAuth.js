import { app } from "@azure/functions";
import {
  clearAdminCookie,
  createAdminCookie,
  isAdminRequest,
} from "../adminSession.js";

function jsonResponse(status, body, headers = {}) {
  return {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
    jsonBody: body,
  };
}

app.http("adminAuth", {
  route: "admin-auth",
  methods: ["GET", "POST", "DELETE"],
  authLevel: "anonymous",
  handler: async (request, context) => {
    if (request.method === "GET") {
      return jsonResponse(200, { authenticated: isAdminRequest(request) });
    }

    if (request.method === "DELETE") {
      return jsonResponse(200, { authenticated: false }, {
        "Set-Cookie": clearAdminCookie(),
      });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(400, { error: "Request JSON is invalid." });
    }

    const configuredSecret = process.env.ADMIN_SECRET || "";
    if (!configuredSecret) {
      context.error("ADMIN_SECRET is not configured.");
      return jsonResponse(503, { error: "Admin access is not configured." });
    }

    if (typeof body.secret !== "string" || body.secret !== configuredSecret) {
      return jsonResponse(401, { error: "Admin authentication failed." });
    }

    return jsonResponse(200, { authenticated: true }, {
      "Set-Cookie": createAdminCookie(),
    });
  },
});
