import { beforeAll, describe, expect, it } from "vitest";
import { createHmac, randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, redact, verifyWebhookSignature } from "@/core/crypto";
import { assertSafeUrl } from "@/core/ssrf";
import { buildRawMessage } from "@/connectors/gmail";

beforeAll(() => { process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64"); });

describe("token encryption", () => {
  it("round-trips and never stores plaintext", () => {
    const enc = encryptSecret("ya29.secret-token");
    expect(enc).not.toContain("secret-token");
    expect(decryptSecret(enc)).toBe("ya29.secret-token");
  });
  it("uses a fresh IV each time", () => {
    expect(encryptSecret("x")).not.toBe(encryptSecret("x"));
  });
  it("detects tampering", () => {
    const parts = encryptSecret("hello").split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });
  it("redacts bearer tokens from logs", () => {
    expect(redact("failed with Bearer ya29.abcDEF123_xyz")).not.toContain("abcDEF");
  });
});

describe("webhook signatures", () => {
  const body = '{"a":1}';
  const sig = createHmac("sha256", "s3cret").update(body).digest("hex");
  it("accepts a valid signature", () => expect(verifyWebhookSignature(body, `sha256=${sig}`, "s3cret")).toBe(true));
  it("rejects wrong secret, tampered body, and missing header", () => {
    expect(verifyWebhookSignature(body, sig, "other")).toBe(false);
    expect(verifyWebhookSignature('{"a":2}', sig, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body, null, "s3cret")).toBe(false);
  });
});

describe("SSRF guard", () => {
  it.each(["http://localhost/x", "http://127.0.0.1/", "http://10.0.0.5/", "http://169.254.169.254/latest/meta-data", "http://192.168.1.1/", "ftp://example.com", "http://[::1]/", "http://user:pw@example.com/"])("blocks %s", (u) => {
    expect(() => assertSafeUrl(u)).toThrow();
  });
  it("allows public https", () => expect(assertSafeUrl("https://example.com/hook").hostname).toBe("example.com"));
});

describe("email header injection", () => {
  it("strips CR/LF from subject and recipients", () => {
    const raw = Buffer.from(buildRawMessage({ to: ["a@b.com\r\nBcc: evil@x.com"], subject: "Hi\r\nBcc: evil@x.com", body: "x" }), "base64url").toString();
    const headerBlock = raw.split("\r\n\r\n")[0]!;
    expect(headerBlock.split("\r\n").some((l) => l.startsWith("Bcc:"))).toBe(false);
  });
});
