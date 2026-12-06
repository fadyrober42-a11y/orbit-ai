import { PrismaClient } from "@prisma/client";
import { parseAutomationDefinition } from "../src/core/automation-schema";

const db = new PrismaClient();

/** Templates are validated with the same schema as AI output, so a broken template fails the seed instead of shipping. */
const templates = [
  {
    slug: "professor-follow-up", category: "Student", name: "Professor follow-up",
    description: "Follow up every 3 hours (9:00–22:00) until the professor replies, max 4 attempts. Requires an initial email thread.",
    definition: {
      name: "Professor follow-up",
      trigger: { type: "interval", every: 3, unit: "hours", timezone: "UTC" },
      actions: [{ type: "check_email_reply", connector: "gmail" }, { type: "send_follow_up", connector: "gmail", vary_message: true }],
      conditions: { allowed_hours: { start: "09:00", end: "22:00" } },
      stop_conditions: { reply_received: true, maximum_attempts: 4 },
      approval: { required_before_activation: true },
    },
  },
  {
    slug: "weekly-report-reminder", category: "Business", name: "Weekly report reminder",
    description: "Every Monday at 09:00, remind yourself to submit the weekly report.",
    definition: {
      name: "Weekly report reminder",
      trigger: { type: "weekly", weekdays: [1], time: "09:00", timezone: "UTC" },
      actions: [{ type: "create_reminder", title: "Submit weekly report" }],
    },
  },
  {
    slug: "daily-planning", category: "Personal", name: "Daily planning",
    description: "Every morning at 08:00, a reminder to plan your day.",
    definition: {
      name: "Daily planning",
      trigger: { type: "daily", time: "08:00", timezone: "UTC" },
      actions: [{ type: "create_reminder", title: "Plan today's priorities" }],
    },
  },
  {
    slug: "assignment-deadline", category: "Student", name: "Assignment deadline reminder",
    description: "Daily 18:00 nudge to check upcoming assignment deadlines.",
    definition: {
      name: "Assignment deadline reminder",
      trigger: { type: "daily", time: "18:00", timezone: "UTC" },
      actions: [{ type: "create_reminder", title: "Check assignment deadlines" }],
    },
  },
];

async function main() {
  for (const t of templates) {
    const definition = parseAutomationDefinition(t.definition);
    await db.automationTemplate.upsert({
      where: { slug: t.slug },
      update: { name: t.name, category: t.category, description: t.description, definition: definition as object },
      create: { slug: t.slug, name: t.name, category: t.category, description: t.description, definition: definition as object },
    });
  }
  console.log(`Seeded ${templates.length} templates`);
}
main().finally(() => db.$disconnect());
