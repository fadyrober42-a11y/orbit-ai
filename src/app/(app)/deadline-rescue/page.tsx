"use client";

import { useRef, useState, type FormEvent } from "react";
import { planDeadlineRescue } from "@/core/deadline-rescue";
import type { GmailDraft } from "../integrations/gmail-account";
import { DateTime } from "luxon";
import { CalendarDraftCard } from "../assistant/calendar-draft";
import { EmailDraft } from "../integrations/email-draft";

type Plan = ReturnType<typeof planDeadlineRescue> & {
  cutoffLabel: string;
  email: GmailDraft;
};

export default function DeadlineRescue() {
  const formRef = useRef<HTMLFormElement>(null);
  const [plan, setPlan] = useState<Plan>();
  const [action, setAction] = useState<"email" | "calendar">();
  const [error, setError] = useState("");

  function clearPlan() {
    setPlan(undefined);
    setAction(undefined);
    setError("");
  }

  function loadExample() {
    const form = formRef.current;
    if (!form) return;
    const day = DateTime.local().plus({ days: 2 }).startOf("day");
    const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    field("approval").value = "Final design approval";
    field("to").value = "";
    field("delivery").value = day.set({ hour: 16 }).toFormat("yyyy-MM-dd'T'HH:mm");
    field("reply").value = day.set({ hour: 15 }).toFormat("yyyy-MM-dd'T'HH:mm");
    field("workHours").value = "3";
    field("language").value = "en";
    form.requestSubmit();
  }

  function buildPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearPlan();
    const data = new FormData(event.currentTarget);
    const approval = String(data.get("approval")).trim();
    const to = String(data.get("to")).trim();
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const arabic = data.get("language") === "ar";

    if (!approval) {
      setError("Enter the approval or item you need from your client.");
      return;
    }

    try {
      const result = planDeadlineRescue({
        delivery: String(data.get("delivery")),
        reply: String(data.get("reply")),
        workHours: Number(data.get("workHours")),
        timezone,
      });
      const format = (locale?: string) => new Intl.DateTimeFormat(locale, {
        dateStyle: "full", timeStyle: "short", timeZone: timezone,
      }).format(result.cutoff) + ` (${timezone})`;
      const cutoffLabel = format();
      const email = arabic ? {
        to,
        subject: `متابعة بخصوص ${approval}`,
        message: result.cutoffPassed
          ? `أهلًا، حابب أتابع مع حضرتك بخصوص ${approval}. عدى الوقت اللي كنت محتاج فيه الرد عشان ألحق ميعاد التسليم المتفق عليه. ممكن تأكد لي إمتى الرد هيكون جاهز عشان نراجع ميعاد التسليم؟`
          : `أهلًا، حابب أتابع مع حضرتك بخصوص ${approval}. ممكن تأكد لي قبل ${format("ar-EG")} عشان أقدر أسلّم في المعاد؟ لو محتاج وقت أكتر، يا ريت تقولي إمتى الرد هيكون جاهز. شكرًا!`,
      } : {
        to,
        subject: `Following up on ${approval}`,
        message: result.cutoffPassed
          ? `Hi, I'm following up on ${approval}. The time I needed your reply by has passed. Could you confirm when I can expect it so we can revisit the delivery date? Thanks!`
          : `Hi, I'm following up on ${approval}. Could you get back to me by ${cutoffLabel} so I can deliver on time? If you need longer, please let me know when I can expect a reply. Thanks!`,
      };
      setPlan({ ...result, cutoffLabel, email });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not calculate the cutoff.");
    }
  }

  const atRisk = plan?.cutoffPassed || plan?.replyTooLate;
  const status = plan?.cutoffPassed ? "Cutoff passed" : atRisk ? "At risk" : "On track";

  return (
    <div className="rescue-workspace">
      <header className="rescue-intro">
        <div>
          <h1>Deadline Rescue</h1>
          <p>See when a late client reply could put your delivery at risk.</p>
        </div>
        <div className="rescue-orbit" aria-hidden="true" />
      </header>
      <div className="rescue-grid">
        <section className="card rescue-card" aria-labelledby="deadline-details">
          <div className="row between rescue-card-header">
            <h2 id="deadline-details">Delivery details</h2>
            <button className="btn" type="button" onClick={loadExample}>Try an example</button>
          </div>
          <form ref={formRef} onSubmit={buildPlan} onChange={clearPlan}>
            <div className="rescue-fields">
              <label className="rescue-wide">What are you waiting for?<input name="approval" required maxLength={120} placeholder="Final design approval" /></label>
              <label>Delivery deadline<input name="delivery" type="datetime-local" required /></label>
              <label>Expected client reply<input name="reply" type="datetime-local" required /></label>
              <label>Hours needed after reply<input name="workHours" type="number" min="0.5" max="168" step="0.5" required aria-describedby="deadline-hours-note" /></label>
              <label>Follow-up language<select name="language"><option value="en">English</option><option value="ar">Egyptian Arabic</option></select></label>
              <label className="rescue-wide">Client email <span className="note">(optional)</span><input name="to" type="email" maxLength={254} placeholder="client@example.com" /></label>
            </div>
            <p className="note" id="deadline-hours-note">Dates use your device’s time zone. Include any breaks or overnight hours in your estimate.</p>
            <button className="btn primary" type="submit">Calculate reply cutoff</button>
          </form>
          {error && <p role="alert" className="error">{error}</p>}
        </section>

        <section className="card rescue-card" aria-labelledby="delivery-risk">
          <h2 id="delivery-risk">Delivery risk</h2>
          <div aria-live="polite" aria-atomic="true">
            {plan ? (
              <div className="rescue-result" data-risk={atRisk ? "high" : "low"}>
                <span className={`badge ${atRisk ? "warn" : "ok"}`}>{status}</span>
                <p className="label rescue-result-label">Latest reply time</p>
                <p className="rescue-cutoff">{plan.cutoffLabel}</p>
                <p>{plan.cutoffPassed
                  ? "Ask when the approval will arrive and revisit the delivery time."
                  : plan.replyTooLate
                    ? "The expected reply leaves too little time. Ask the client for an earlier reply."
                    : "The expected reply leaves enough time based on your estimate."}</p>
              </div>
            ) : <p className="empty">Calculate a cutoff to see whether the expected reply leaves enough time.</p>}
          </div>
          {plan && (
            <>
              <h3 className="rescue-action-heading">Next action</h3>
              <div className="row">
                <button type="button" className="btn" aria-pressed={action === "email"} aria-controls="rescue-email" onClick={() => setAction("email")}>Review Gmail follow-up</button>
                {plan.reminderDraft && (
                  <button type="button" className="btn" aria-pressed={action === "calendar"} aria-controls="rescue-calendar" onClick={() => setAction("calendar")}>Review Calendar check-in</button>
                )}
              </div>
              <div id="rescue-email" hidden={action !== "email"}>
                {action && <EmailDraft draft={plan.email} />}
              </div>
              {plan.reminderDraft && (
                <div id="rescue-calendar" hidden={action !== "calendar"}>
                  {action && <CalendarDraftCard draft={plan.reminderDraft} />}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
