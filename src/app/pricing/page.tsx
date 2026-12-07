import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "../public-header";

export const metadata: Metadata = { title: "Plans & pricing | Orbit AI" };

export default function Pricing() {
  return (
    <div className="orbit-public">
      <PublicHeader />
      <main className="orbit-pricing">
        <header>
          <h1>Plans &amp; pricing</h1>
          <p>Use Deadline Rescue in the free beta. Orbit Pro is planned for ongoing client work.</p>
        </header>
        <div className="orbit-plan-grid">
          <section className="card orbit-plan">
            <h2>Free beta</h2>
            <p className="orbit-price">$0</p>
            <ul>
              <li>Calculate a client reply cutoff</li>
              <li>Draft a follow-up in English or Egyptian Arabic</li>
              <li>Review a Calendar check-in</li>
            </ul>
            <Link className="btn primary orbit-submit" href="/login">Open the free beta</Link>
          </section>
          <section className="card orbit-plan orbit-plan-pro">
            <div className="row between"><h2>Orbit Pro</h2><span className="badge">Planned</span></div>
            <p className="orbit-price">$10 <span>USD / month</span></p>
            <ul>
              <li>Save multiple client projects</li>
              <li>Track approvals that are still pending</li>
              <li>Get alerts when a delay puts delivery at risk</li>
            </ul>
            <p className="note">Checkout opens here when Pro is available.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
