import Link from "next/link";
import { PublicHeader } from "./public-header";

export default function Home() {
  return (
    <div className="orbit-public">
      <PublicHeader />
      <main className="orbit-landing">
        <section className="orbit-hero">
          <div className="orbit-art" aria-hidden="true"><i /><i /><i /></div>
          <div>
            <p className="orbit-kicker">Orbit AI</p>
            <h1>Keep client work on schedule.</h1>
            <p>See when a late reply puts delivery at risk. Orbit calculates your cutoff and prepares a follow-up you can review.</p>
            <div className="row">
              <Link className="btn primary orbit-submit" href="/login">Open the free beta</Link>
              <Link className="btn orbit-secondary" href="/pricing">See plans</Link>
            </div>
          </div>
          <div className="orbit-example" aria-label="Deadline Rescue example">
            <h2>Final design approval</h2>
            <dl>
              <div><dt>Delivery deadline</dt><dd>Friday, 4 PM</dd></div>
              <div><dt>Expected client reply</dt><dd>Friday, 3 PM</dd></div>
              <div><dt>Latest safe reply</dt><dd>Friday, 1 PM</dd></div>
            </dl>
            <p><strong>At risk.</strong> An earlier approval gives you the three hours you need to finish.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
