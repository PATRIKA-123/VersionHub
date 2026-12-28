import crypto from "node:crypto";
import { prisma } from "./prisma.js";
import { IS_PROD } from "./config.js";

export function isSafeWebhookUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    // Always block link-local / cloud metadata endpoints
    if (host === "169.254.169.254" || host.endsWith(".internal")) return false;
    if (IS_PROD && (host === "localhost" || host === "127.0.0.1" || host === "::1")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function signWebhookPayload(secret, bodyString) {
  return (
    "sha256=" +
    crypto.createHmac("sha256", secret).update(bodyString, "utf8").digest("hex")
  );
}

export async function deliverWebhook(webhook, event, payload) {
  const deliveryId = crypto.randomUUID();
  const bodyString = JSON.stringify({
    id: deliveryId,
    event,
    timestamp: new Date().toISOString(),
    ...payload,
  });
  const signature = signWebhookPayload(webhook.secret, bodyString);

  let statusCode = null;
  let responseBody = "";
  let success = false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "VersionHub-Webhook/1.0",
        "X-VersionHub-Event": event,
        "X-VersionHub-Delivery": deliveryId,
        "X-VersionHub-Signature-256": signature,
      },
      body: bodyString,
      signal: controller.signal,
    });
    clearTimeout(timer);
    statusCode = res.status;
    responseBody = (await res.text().catch(() => "")).slice(0, 1000);
    success = res.ok;
  } catch (err) {
    responseBody = String(err?.message || "Network error").slice(0, 500);
    success = false;
  }

  return prisma.webhookDelivery.create({
    data: {
      webhookId: webhook.id,
      event,
      payload,
      statusCode,
      responseBody,
      success,
    },
  });
}

export function dispatchRepoWebhooks(repoId, event, payload) {
  prisma.webhook
    .findMany({
      where: {
        repoId,
        active: true,
        events: { has: event },
      },
    })
    .then((hooks) => {
      for (const hook of hooks) {
        deliverWebhook(hook, event, payload).catch(() => {});
      }
    })
    .catch(() => {});
}
