import { TableClient } from "@azure/data-tables";
import { app } from "@azure/functions";
import { BlobServiceClient } from "@azure/storage-blob";
import {
  clearAdminCookie,
  createAdminCookie,
  isAdminRequest,
} from "../adminSession.js";

const connectionString = process.env.AzureWebJobsStorage;
const tableName = process.env.PRONUNCIATION_TABLE_NAME || "PronunciationCorrections";
const containerName = process.env.PRONUNCIATION_CONTAINER || "pronunciation-corrections";
const allowedOrigins = new Set(
  (process.env.SPEECH_ALLOWED_ORIGINS || "https://powerplatformprojects.github.io")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

let storageReady;

function jsonResponse(status, body, origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };

  if (origin && allowedOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, PUT, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, X-Profile-Id, X-Admin-Global";
  }

  return status === 204 ? { status, headers } : { status, headers, jsonBody: body };
}

function getStorageClients() {
  if (!connectionString) throw new Error("AzureWebJobsStorage is not configured.");
  const tableClient = TableClient.fromConnectionString(connectionString, tableName);
  const blobContainer = BlobServiceClient.fromConnectionString(connectionString)
    .getContainerClient(containerName);
  return { tableClient, blobContainer };
}

async function ensureStorage() {
  if (!storageReady) {
    storageReady = (async () => {
      const { tableClient, blobContainer } = getStorageClients();
      try {
        await tableClient.createTable();
      } catch (error) {
        if (error.statusCode !== 409) throw error;
      }
      await blobContainer.createIfNotExists();
      return { tableClient, blobContainer };
    })();
  }
  return storageReady;
}

function profileIdFrom(request) {
  const profileId = request.headers.get("x-profile-id") || "";
  return /^[a-f0-9-]{32,80}$/i.test(profileId) ? profileId : "";
}

function formKeyFrom(requestOrBody) {
  const value = typeof requestOrBody === "string"
    ? requestOrBody
    : requestOrBody?.formKey;
  return typeof value === "string" && /^[a-z0-9_-]+:[a-z0-9_-]+:[a-z0-9_-]+$/i.test(value)
    ? value
    : "";
}

function rowKeyFor(formKey) {
  return Buffer.from(formKey).toString("base64url");
}

function decodeAudio(audioBase64) {
  if (typeof audioBase64 !== "string" || !audioBase64) return null;
  const match = audioBase64.match(/^data:(audio\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i);
  if (!match) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 2 * 1024 * 1024) return null;
  return { buffer, contentType: match[1].toLowerCase() };
}

app.http("pronunciation", {
  route: "pronunciation",
  methods: ["GET", "PUT", "OPTIONS"],
  authLevel: "anonymous",
  handler: async (request, context) => {
    const origin = request.headers.get("origin") || "";
    if (origin && !allowedOrigins.has(origin)) {
      return jsonResponse(403, { error: "Origin is not allowed." }, "");
    }
    if (request.method === "OPTIONS") return jsonResponse(204, {}, origin);

    const adminGlobal = request.headers.get("x-admin-global") === "1" && isAdminRequest(request);
    const profileId = adminGlobal ? "__admin__" : profileIdFrom(request);
    if (!profileId) return jsonResponse(400, { error: "A valid profile ID is required." }, origin);

    let body = null;
    if (request.method === "PUT") {
      try {
        body = await request.json();
      } catch {
        return jsonResponse(400, { error: "Request JSON is invalid." }, origin);
      }
    }

    const formKey = formKeyFrom(body || request.query.get("formKey"));
    if (!formKey) return jsonResponse(400, { error: "A valid form key is required." }, origin);

    try {
      const { tableClient, blobContainer } = await ensureStorage();
      const rowKey = rowKeyFor(formKey);

      if (request.method === "GET") {
        let entity;
        try {
          entity = await tableClient.getEntity(profileId, rowKey);
        } catch (error) {
          if (error.statusCode === 404 && !adminGlobal) {
            try {
              entity = await tableClient.getEntity("__admin__", rowKey);
            } catch (globalError) {
              if (globalError.statusCode === 404) return jsonResponse(200, {}, origin);
              throw globalError;
            }
          } else if (error.statusCode === 404) {
            return jsonResponse(200, {}, origin);
          } else {
            throw error;
          }
        }

        let audioBase64 = "";
        if (entity.audioBlobName) {
          const blob = blobContainer.getBlobClient(entity.audioBlobName);
          const audio = await blob.downloadToBuffer();
          audioBase64 = `data:${entity.audioContentType || "audio/webm"};base64,${audio.toString("base64")}`;
        }
        return jsonResponse(200, {
          formKey,
          phonetic: entity.phonetic || "",
          audioBase64,
          updatedAt: entity.updatedAt || "",
        }, origin);
      }

      if (!adminGlobal && request.headers.get("x-admin-global") === "1") {
        return jsonResponse(403, { error: "Admin authentication is required." }, origin);
      }

      const phonetic = typeof body.phonetic === "string" ? body.phonetic.trim().slice(0, 240) : "";
      const audio = decodeAudio(body.audioBase64);
      if (!phonetic && !audio) {
        return jsonResponse(400, { error: "Provide an IPA correction or a recording." }, origin);
      }

      let existing = {};
      try {
        existing = await tableClient.getEntity(profileId, rowKey);
      } catch (error) {
        if (error.statusCode !== 404) throw error;
      }

      let audioBlobName = existing.audioBlobName || "";
      let audioContentType = existing.audioContentType || "";
      if (audio) {
        audioBlobName = `${profileId}/${rowKey}.webm`;
        audioContentType = audio.contentType;
        await blobContainer.getBlockBlobClient(audioBlobName).uploadData(audio.buffer, {
          blobHTTPHeaders: { blobContentType: audioContentType },
        });
      }

      await tableClient.upsertEntity({
        partitionKey: profileId,
        rowKey,
        formKey,
        phonetic,
        audioBlobName,
        audioContentType,
        updatedAt: new Date().toISOString(),
      }, "Replace");

      return jsonResponse(200, { formKey, phonetic, hasRecording: Boolean(audioBlobName) }, origin);
    } catch (error) {
      context.error("Pronunciation storage request failed.", error);
      return jsonResponse(503, { error: "Pronunciation storage is unavailable." }, origin);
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
      return { status: 400, headers: responseHeaders, jsonBody: { error: "Request JSON is invalid." } };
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
