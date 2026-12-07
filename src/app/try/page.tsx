import { PublicHeader } from "../public-header";
import { TrialChat } from "./trial-chat";

export default function TryOrbit() {
  return (
    <div className="orbit-public">
      <PublicHeader />
      <main className="orbit-landing orbit-try">
        <header className="orbit-assistant-hero">
          <h1>Try Orbit’s AI chat</h1>
          <p>Ask a question, plan your week, or give Orbit something to write.</p>
        </header>
        <TrialChat />
      </main>
    </div>
  );
}
