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
            <p className="orbit-kicker">Deadline Rescue</p>
            <h2>Know sooner when delivery is at risk.</h2>
            <p>Find your latest safe reply time and follow up with clients before a late approval stalls the work.</p>
          </div>
        </section>
        <section className="auth-pane" aria-labelledby="auth-heading">
          {children}
        </section>
      </main>
    </div>
  );
}
