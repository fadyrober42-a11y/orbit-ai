import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { SignOut } from "./signout";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const user = await db.user.findUnique({ where: { id: s.userId } });
  if (!user) redirect("/login");

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Orbit AI</div>
        <nav aria-label="Main">
          <Link href="/">Overview</Link>
          <Link href="/assistant">AI Assistant</Link>
          <Link href="/automations">Automations</Link>
          <Link href="/integrations">Integrations</Link>
        </nav>
        <div className="note" style={{ padding: "18px 10px 6px" }}>{user.name ?? user.email}</div>
        <SignOut />
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
