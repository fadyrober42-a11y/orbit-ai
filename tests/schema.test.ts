import { describe, expect, it } from "vitest";
import { DefinitionError, buildPreview, parseAutomationDefinition } from "@/core/automation-schema";
import { followUpDef } from "./helpers";

describe("automation schema", () => {
  it("accepts the spec's professor follow-up example", () => {
    expect(followUpDef().name).toBe("Professor Email Follow-Up");
  });
  it("rejects unknown fields (strict)", () => {
    expect(() => parseAutomationDefinition({ ...followUpDef(), sneaky: 1 })).toThrow(DefinitionError);
  });
  it("rejects invalid time zones", () => {
    const d = followUpDef();
    expect(() => parseAutomationDefinition({ ...d, trigger: { ...d.trigger, timezone: "Mars/Olympus" } })).toThrow(/time zone/);
  });
  it("enforces anti-spam minimum interval", () => {
    const d = followUpDef();
    expect(() => parseAutomationDefinition({ ...d, trigger: { type: "interval", every: 5, unit: "minutes", timezone: "UTC" } })).toThrow(/15 minutes/);
  });
  it("requires maximum_attempts for follow-ups", () => {
    const d = followUpDef();
    expect(() => parseAutomationDefinition({ ...d, stop_conditions: { reply_received: true } })).toThrow(/maximum_attempts/);
  });
  it("rejects connectors that do not exist", () => {
    const d = followUpDef();
    expect(() => parseAutomationDefinition({ ...d, actions: [{ type: "send_follow_up", connector: "evilcorp" }] })).toThrow(DefinitionError);
  });
  it("builds a preview with permissions and approval flag", () => {
    const p = buildPreview(followUpDef());
    expect(p.connectors).toEqual(["gmail"]);
    expect(p.approvalRequired).toBe(true);
    expect(p.requiredPermissions[0]).toContain("gmail.send");
  });
});
