import Link from "next/link";
import AppShell from "../components/AppShell";

export default function NotFound() {
  return (
    <AppShell
      title="PAGE NOT FOUND"
      badge="404 · Workspace unavailable"
      footer="Wicked Studio · Every tool runs locally in your browser · No account required"
    >
      <section className="notFound">
        <div>
          <h1>Nothing <em>wicked</em> here.</h1>
          <p>That Wicked Studio page does not exist. Pick a workspace and keep creating.</p>
          <div className="notFoundLinks">
            <Link href="/">GIF Creator</Link>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/ascii">ASCII Studio</Link>
            <Link href="/design">Design Studio</Link>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
