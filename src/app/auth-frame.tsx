import type { ReactNode } from "react";
import { PublicHeader } from "./public-header";

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="orbit-public">
      <PublicHeader />
      <main className="auth-frame">
        <section className="auth-story">
          <div className="orbit-art" aria-hidden="true"><i /><i /><i /></div>
          <div className="auth-story-copy">
            <p className="orbit-kicker">Your personal assistant</p>
            <h2>A little help for the day ahead.</h2>
            <p>Remember what matters, make time for your plans, and stay in touch with the people you care about.</p>
          </div>
        </section>
        <section className="auth-pane" aria-labelledby="auth-heading">
          {children}
        </section>
      </main>
    </div>
  );
}
