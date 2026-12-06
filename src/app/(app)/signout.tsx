"use client";
import { api } from "@/lib/client";

export function SignOut() {
  return (
    <button className="btn" onClick={async () => { await api("/api/auth/logout", { method: "POST", body: {} }); window.location.href = "/login"; }}>
      Sign out
    </button>
  );
}
