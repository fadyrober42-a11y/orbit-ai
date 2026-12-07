import Link from "next/link";

export function PublicHeader() {
  return (
    <header className="orbit-public-head">
      <Link className="orbit-wordmark" href="/" aria-label="Orbit AI home"><span className="brand-mark" aria-hidden="true" />Orbit AI</Link>
      <nav aria-label="Public navigation">
        <Link href="/try">Try AI</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/login">Sign in</Link>
      </nav>
    </header>
  );
}
