import { redirect } from "next/navigation";

const STATIC = Boolean(process.env.NEXT_STATIC_EXPORT);

/**
 * Root route. On a server host this redirects to /en. A static export cannot
 * run redirect(), so it emits a small forwarding page instead (meta refresh plus
 * a script, with a plain link for no-JS visitors).
 */
export default function RootPage() {
  if (!STATIC) redirect("/en");

  return (
    <>
      <meta httpEquiv="refresh" content="0; url=/en" />
      <div className="container" style={{ padding: "4rem 0", textAlign: "center" }}>
        <p className="lead" style={{ marginBottom: "1.5rem" }}>
          Velora Bakery
        </p>
        <a className="btn" href="/en">
          English
        </a>{" "}
        <a className="btn btn--outline" href="/ar">
          العربية
        </a>
      </div>
      <script
        dangerouslySetInnerHTML={{
          __html: "window.location.replace('/en' + window.location.search);",
        }}
      />
    </>
  );
}
