import { useEffect, useRef, useState } from "react";
import { brands } from "./data";
import { Desk } from "./Desk";
import { LocationPage } from "./LocationPage";
import { NetworkPage } from "./NetworkPage";
import { NetworkResults, Results } from "./Results";
import { Rules } from "./Rules";
import { useNetwork } from "./useNetwork";

const REPO = "https://github.com/jayAInth/brandcheck";
const TITLES: Record<string, string> = {
  "": "All locations",
  location: "One location",
  text: "Check one text",
  results: "How well it works",
};

function useRoute(): [string, string] {
  const read = () => window.location.hash.replace(/^#\/?/, "");
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const [page = "", id = ""] = route.split("/");
  return [page, decodeURIComponent(id)];
}

export function App() {
  const [page, id] = useRoute();
  const network = useNetwork();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => {
    document.title = `${TITLES[page] ?? "Not found"} | Brandcheck`;
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [page, id]);

  const link = (to: string, name: string, current = page === to) => (
    <a href={`#/${to}`} aria-current={current ? "page" : undefined}>
      {name}
    </a>
  );

  return (
    <>
      <header className="top">
        <a className="wordmark" href="#/">
          Brandcheck
        </a>
        <nav aria-label="Main">
          {link("", "Locations", page === "" || page === "location")}
          {link("text", "One text")}
          {link("results", "How well it works")}
          <a href={REPO}>Code</a>
        </nav>
      </header>
      <main ref={main} tabIndex={-1}>
        {page === "" && <NetworkPage data={network} />}
        {page === "location" && <LocationPage key={id} id={id} data={network} />}
        {page === "text" && <TextPage />}
        {page === "results" && (
          <>
            <h1>How well it works</h1>
            <p className="lead">
              Measured on made-up texts with known mistakes. Every number comes from a script in the
              repository, and every mistake it made is listed there.
            </p>
            <NetworkResults />
            <Results />
          </>
        )}
        {!(page in TITLES) && (
          <p>
            There is nothing here. <a href="#/">Back to the locations</a>
          </p>
        )}
      </main>
      <footer>
        Wendelrad and Perlbrack are fictional, and all their texts are synthetic. What you type or
        open stays in this browser. MIT licence, <a href={REPO}>source on GitHub</a>.
      </footer>
    </>
  );
}

function TextPage() {
  const [brandId, setBrandId] = useState(brands[0]!.id);
  const brand = brands.find((b) => b.id === brandId)!;
  return (
    <>
      <h1>Check one text</h1>
      <p className="lead">
        The rules that code can match run live on whatever you type. Two fictional brands to try.
      </p>
      <Desk brand={brand} onBrand={setBrandId} />
      <Rules brand={brand} />
    </>
  );
}
