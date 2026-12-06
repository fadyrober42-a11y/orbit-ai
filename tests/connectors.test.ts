import { describe, expect, it } from "vitest";
import { GmailConnector } from "@/connectors/gmail";
import { OutlookConnector } from "@/connectors/outlook";
import { ConnectorError } from "@/connectors/types";
import { createRegistry } from "@/connectors/registry";

const tokens = { getAccessToken: async () => "tok" };
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe("Gmail connector (mocked HTTP)", () => {
  it("returns ids only when Gmail confirms", async () => {
    const c = new GmailConnector(tokens, json(200, { id: "m1", threadId: "t1" }) as any);
    expect(await c.sendEmail("a", { to: ["x@y.com"], subject: "s", body: "b" })).toMatchObject({ providerMessageId: "m1", threadId: "t1" });
  });
  it("treats a 200 without ids as unconfirmed, not success", async () => {
    const c = new GmailConnector(tokens, json(200, {}) as any);
    await expect(c.sendEmail("a", { to: ["x@y.com"], subject: "s", body: "b" })).rejects.toBeInstanceOf(ConnectorError);
  });
  it("marks 429/5xx retryable and 4xx not", async () => {
    const r429 = new GmailConnector(tokens, json(429, {}) as any);
    await expect(r429.sendEmail("a", { to: ["x@y.com"], subject: "s", body: "b" })).rejects.toMatchObject({ retryable: true });
    const r401 = new GmailConnector(tokens, json(401, {}) as any);
    await expect(r401.sendEmail("a", { to: ["x@y.com"], subject: "s", body: "b" })).rejects.toMatchObject({ retryable: false });
  });
  it("identifies a disabled Gmail API without exposing Google's response text", async () => {
    const response = {
      error: { message: "internal project ID", details: [{ reason: "SERVICE_DISABLED" }] },
    };
    const c = new GmailConnector(tokens, json(403, response) as any);
    await expect(c.sendEmail("a", { to: ["x@y.com"], subject: "s", body: "b" })).rejects.toMatchObject({
      message: "The Gmail API is disabled for Orbit’s Google Cloud project. Enable the Gmail API in that project.",
      providerStatus: "403",
      retryable: false,
    });
  });
  it("detects a reply from someone else after the cutoff, ignoring our own messages", async () => {
    const msgs = { messages: [
      { id: "1", internalDate: "1000", labelIds: ["SENT"], payload: { headers: [{ name: "From", value: "me@x.com" }] } },
      { id: "2", internalDate: "5000", labelIds: ["INBOX"], payload: { headers: [{ name: "From", value: "Prof <prof@u.edu>" }] } },
    ] };
    const c = new GmailConnector(tokens, json(200, msgs) as any);
    expect(await c.checkReply("a", { threadId: "t", since: new Date(2000), selfAddress: "me@x.com" })).toEqual({ replied: true, replyMessageId: "2" });
    expect((await c.checkReply("a", { threadId: "t", since: new Date(9000), selfAddress: "me@x.com" })).replied).toBe(false);
  });
});

describe("Outlook connector (mocked HTTP)", () => {
  it("creates a draft then sends it, returning conversationId for reply tracking", async () => {
    const calls: string[] = [];
    const f = async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url.split("/v1.0/me")[1]}`);
      return url.endsWith("/send") ? new Response(null, { status: 202 }) : new Response(JSON.stringify({ id: "d1", conversationId: "c1" }), { status: 201 });
    };
    const c = new OutlookConnector(tokens, f as any);
    const r = await c.sendEmail("a", { to: ["x@y.com"], subject: "s", body: "b" });
    expect(r).toMatchObject({ providerMessageId: "d1", threadId: "c1", providerStatus: "202" });
    expect(calls).toEqual(["POST /messages", "POST /messages/d1/send"]);
  });
});

describe("registry honesty", () => {
  it("lists unbuilt integrations as planned, never working", async () => {
    const { plannedConnectors } = await import("@/connectors/registry");
    expect(plannedConnectors().every((c) => c.status === "planned")).toBe(true);
  });
  it("mock registry connectors report mode mock", () => {
    expect(createRegistry("mock").get("gmail").mode).toBe("mock");
  });
});
