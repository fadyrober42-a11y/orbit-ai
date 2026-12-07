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
            <p className="orbit-kicker">Your personal assistant</p>
            <h1>Make room for what matters.</h1>
            <p>Ask Orbit to remember a task, plan your day, or help you keep in touch with someone.</p>
            <div className="row">
              <Link className="btn primary orbit-submit" href="/login?mode=signup">Start 30-day free trial</Link>
              <Link className="btn orbit-secondary" href="/try">Try the AI chat</Link>
            </div>
          </div>
          <section className="orbit-example orbit-example-chat" aria-labelledby="orbit-example-title">
            <h2 id="orbit-example-title">A quick check-in</h2>
            <p><strong>You</strong> Remind me to check in with Maya tomorrow at 6 PM.</p>
            <p><strong>Orbit</strong> I can save that for tomorrow at 6 PM. Want to add it to your reminders?</p>
          </section>
        </section>
      </main>
    </div>
  );
}
