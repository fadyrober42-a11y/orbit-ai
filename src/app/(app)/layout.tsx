import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { Navigation } from "./navigation";
import { SignOut } from "./signout";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const user = await db.user.findFirst({ where: { id: s.userId, memberships: { some: { workspaceId: s.workspaceId } } }, select: { name: true, email: true } });
  if (!user) redirect("/login");

  return (
    <div className="shell">
      <aside className="side">
        <Link className="brand workspace-brand" href="/dashboard"><span className="brand-mark" aria-hidden="true" />Orbit AI</Link>
        <Navigation />
        <div className="workspace-account">
          <span className="note">{user.name ?? user.email}</span>
          <SignOut />
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
