import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "../public-header";
import { monthlyPrice, trialDays } from "@/core/trial";

export const metadata: Metadata = { title: "Plans & pricing | Orbit AI" };

export default function Pricing() {
  return (
    <div className="orbit-public">
      <PublicHeader />
      <main className="orbit-pricing">
        <header>
          <h1>Try Orbit free for {trialDays} days</h1>
          <p>Your trial starts when you create your account. No card required.</p>
        </header>
        <div className="orbit-plan-grid">
          <section className="card orbit-plan">
            <h2>{trialDays}-day trial</h2>
            <p className="orbit-price">$0</p>
            <ul>
              <li>Ask Orbit to plan your day</li>
              <li>Save reminders and see what’s due in Orbit</li>
              <li>Draft a message or review a Calendar event</li>
            </ul>
            <Link className="btn primary orbit-submit" href="/login?mode=signup">Start free trial</Link>
          </section>
          <section className="card orbit-plan orbit-plan-pro">
            <div className="row between"><h2>Orbit Pro</h2><span className="badge">Checkout pending</span></div>
            <p className="orbit-price">${monthlyPrice} <span>USD / month</span></p>
            <p>Continue using the assistant, reminders, and connected tools after your trial.</p>
            <p className="note">You can review your saved reminders when your trial ends. Charges start only after checkout is available and you subscribe.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
