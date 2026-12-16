import { InsightsPage } from "./InsightsPage";
import { useEffect, useState } from "react";
import { ClaimPage } from "./ClaimPage";
import { InstructionsPage } from "./InstructionsPage";
import { QueuePage } from "./QueuePage";

function currentRoute(): string {
  return window.location.hash.slice(1) || "/";
}

function Page({ route }: Readonly<{ route: string }>) {
  if (route === "/insights") return <InsightsPage />;
  if (route === "/instructions") return <InstructionsPage />;
  const claimId = /^\/claims\/([\w-]+)$/.exec(route)?.[1];
  if (claimId) return <ClaimPage key={claimId} claimId={claimId} />;
  return <QueuePage />;
}

export function App() {
  const [route, setRoute] = useState(currentRoute);

  useEffect(() => {
    const onChange = () => {
      setRoute(currentRoute());
    };
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("hashchange", onChange);
    };
  }, []);

  return (
    <div className="shell">
      <header className="masthead">
        <a className="brand" href="#/">
          UnderCover
        </a>
        <span className="tagline">Claims, handled with care</span>
        <nav aria-label="Main">
          <a href="#/" aria-current={route === "/" ? "page" : undefined}>
            Queue
          </a>
          <a
            href="#/insights"
            aria-current={route === "/insights" ? "page" : undefined}
          >
            Insights
          </a>
          <a
            href="#/instructions"
            aria-current={route === "/instructions" ? "page" : undefined}
          >
            Agent instructions
          </a>
        </nav>
      </header>
      <main>
        <Page route={route} />
      </main>
    </div>
  );
}
