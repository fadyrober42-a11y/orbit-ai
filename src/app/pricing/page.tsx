import type { Metadata } from "next";
import { billingConfig, getBilling } from "@/lib/billing";
import { getSession } from "@/lib/session";
import { Checkout } from "./checkout";
import Link from "next/link";
import { PublicHeader } from "../public-header";
import { monthlyPrice, trialDays } from "@/core/trial";

export const metadata: Metadata = { title: "Plans & pricing | Orbit AI" };

export default async function Pricing() {
  const configured = billingConfig();
  const session = configured ? await getSession() : null;
  const billing = session ? await getBilling(session.workspaceId) : null;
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
            <div className="row between"><h2>Orbit Pro</h2><span className="badge">{billing?.active ? "Active" : configured?.sandbox ? "Test checkout" : configured ? "Monthly" : "Checkout pending"}</span></div>
            <p className="orbit-price">${monthlyPrice} <span>USD / month</span></p>
            <p>Continue using the assistant, reminders, and connected tools after your trial.</p>
            {configured && (session ? <>{!billing?.active && <Checkout manage={false} />}{billing?.customerId && <Checkout manage />}</> : <Link href="/login">Sign in to subscribe</Link>)}
            <p className="note">Your trial never starts a charge. Purchasing Pro begins a separate paid subscription.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
