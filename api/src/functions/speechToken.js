import { app } from "@azure/functions";
import {
  clearAdminCookie,
  createAdminCookie,
  isAdminRequest,
} from "../adminSession.js";

const region = process.env.SPEECH_REGION || "eastus";
const allowedOrigins = new Set(
  (process.env.SPEECH_ALLOWED_ORIGINS || "https://powerplatformprojects.github.io")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

function jsonResponse(status, body, origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };

  if (origin && allowedOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }

  return status === 204 ? { status, headers } : { status, headers, jsonBody: body };
}

app.http("speechToken", {
  route: "speech-token",
  methods: ["GET", "OPTIONS"],
  authLevel: "anonymous",
  handler: async (request, context) => {
    const origin = request.headers.get("origin") || "";

    // Same-origin GETs normally omit the Origin header. Requests with an
    // Origin header are restricted to the configured browser origins.
    if (origin && !allowedOrigins.has(origin)) {
      return jsonResponse(403, { error: "Origin is not allowed." }, "");
    }

    if (request.method === "OPTIONS") {
      return jsonResponse(204, {}, origin);
    }

    const speechKey = process.env.SPEECH_KEY;
    if (!speechKey) {
      context.error("SPEECH_KEY is not configured.");
      return jsonResponse(503, { error: "Speech service is not configured yet." }, origin);
    }

    try {
      const tokenResponse = await fetch(
        `https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
        {
          method: "POST",
          headers: { "Ocp-Apim-Subscription-Key": speechKey },
        },
      );

      if (!tokenResponse.ok) {
        context.error(`Speech token request failed with status ${tokenResponse.status}.`);
        return jsonResponse(502, { error: "Could not obtain a Speech token." }, origin);
      }

      const token = await tokenResponse.text();
      return jsonResponse(200, { token, region, expiresInSeconds: 540 }, origin);
    } catch (error) {
      context.error("Speech token request failed.", error);
      return jsonResponse(502, { error: "Could not connect to Azure Speech." }, origin);
    }
  },
});

app.http("adminAuth", {
  route: "admin-auth",
  methods: ["GET", "POST", "DELETE"],
  authLevel: "anonymous",
  handler: async (request, context) => {
    const responseHeaders = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    };

    if (request.method === "GET") {
      return {
        status: 200,
        headers: responseHeaders,
        jsonBody: { authenticated: isAdminRequest(request) },
      };
    }

    if (request.method === "DELETE") {
      return {
        status: 200,
        headers: { ...responseHeaders, "Set-Cookie": clearAdminCookie() },
        jsonBody: { authenticated: false },
      };
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return {
        status: 400,
        headers: responseHeaders,
        jsonBody: { error: "Request JSON is invalid." },
      };
    }

    const configuredSecret = process.env.ADMIN_SECRET || "";
    if (!configuredSecret) {
      context.error("ADMIN_SECRET is not configured.");
      return {
        status: 503,
        headers: responseHeaders,
        jsonBody: { error: "Admin access is not configured." },
      };
    }

    if (typeof body.secret !== "string" || body.secret !== configuredSecret) {
      return {
        status: 401,
        headers: responseHeaders,
        jsonBody: { error: "Admin authentication failed." },
      };
    }

    return {
      status: 200,
      headers: { ...responseHeaders, "Set-Cookie": createAdminCookie() },
      jsonBody: { authenticated: true },
    };
  },
});
