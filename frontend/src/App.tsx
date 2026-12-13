import {useEffect, useState, type ReactNode} from "react";
import {Activity} from "./components/Activity";
import {AdminPanel} from "./components/AdminPanel";
import {BuyPanel} from "./components/BuyPanel";
import {Contracts} from "./components/Contracts";
import {DevTools} from "./components/DevTools";
import {Faq} from "./components/Faq";
import {Header, Logo} from "./components/Header";
import {Hero} from "./components/Hero";
import {HowToBuy} from "./components/HowToBuy";
import {MyTokens} from "./components/MyTokens";
import {ProjectCard} from "./components/ProjectCard";
import {Referral} from "./components/Referral";
import {Staircase} from "./components/Staircase";
import {Timeline} from "./components/Timeline";
import {Toasts} from "./components/Toasts";
import {usePresale} from "./hooks/usePresale";
import {useWallet} from "./hooks/useWallet";
import {isLocalChain} from "./lib/config";

const REPO = "https://github.com/asidev7/wusdtokenapp";

type TabId = "tokens" | "referral" | "activity" | "admin" | "dev";

export default function App() {
  const {data, error} = usePresale();
  const {account} = useWallet();
  const isOwner = !!account && !!data && account.toLowerCase() === data.owner.toLowerCase();

  const tabs: {id: TabId; label: string}[] = [
    {id: "tokens", label: "My tokens"},
    {id: "referral", label: "Referral"},
    {id: "activity", label: "Recent purchases"},
    ...(isOwner ? [{id: "admin" as const, label: "Admin"}] : []),
    ...(isLocalChain ? [{id: "dev" as const, label: "Test tools"}] : []),
  ];
  const [tab, setTab] = useState<TabId>("tokens");
  useEffect(() => {
    if (!tabs.some((t) => t.id === tab)) setTab("tokens");
  }, [tabs, tab]);

  useEffect(() => {
    if (data) document.title = `${data.token.name} presale`;
  }, [data?.token.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = data?.token.name ?? "USDV";

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-sheet focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <Header />

      <main id="main" tabIndex={-1} className="focus:outline-none">
        <Hero />

        <div className="mx-auto max-w-page px-4 sm:px-6">
          {error && (
            <p className="mt-8 rounded-lg border border-danger/50 bg-sheet px-4 py-3 text-danger" role="alert">
              {error}
            </p>
          )}

          <Section id="projects" title="Projects" intro="The presale currently live on the platform, read directly from the chain.">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start">
              <ProjectCard />
              <div id="buy" className="scroll-mt-28 lg:sticky lg:top-24">
                <BuyPanel />
              </div>
            </div>

            <div className="mt-16">
              <SubTitle title="Price tiers" intro="The price rises with each tier sold. Early tiers add bonus tokens to your purchase." />
              <div className="rounded-2xl border border-rule bg-sheet p-5 sm:p-7">
                {data && <Staircase stages={data.stages} current={Number(data.sale.currentStage)} decimals={data.token.decimals} />}
              </div>
            </div>

            <div className="mt-16">
              <SubTitle title="Schedule" intro="From the sale opening to full unlock. Dates follow chain time." />
              <div className="rounded-2xl border border-rule bg-sheet p-5 sm:p-7">
                <Timeline />
              </div>
            </div>
          </Section>

          <Section id="dashboard" title="Dashboard" intro="Your tokens, their vesting, your referral link and the latest purchases.">
            <div role="tablist" aria-label="Dashboard" className="-mx-4 flex gap-1 overflow-x-auto border-b border-rule px-4 sm:mx-0 sm:px-0">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`-mb-px shrink-0 border-b-2 px-3 py-3 font-semibold transition-colors ${
                    tab === t.id ? "border-foil text-ink" : "border-transparent text-ink-2 hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-8">
              {tab === "tokens" && <MyTokens />}
              {tab === "referral" && <Referral />}
              {tab === "activity" && <Activity />}
              {tab === "admin" && isOwner && <AdminPanel />}
              {tab === "dev" && isLocalChain && <DevTools />}
            </div>
          </Section>

          <Section id="resources" title="Resources" intro="Everything you need to buy, track and verify the presale.">
            <div id="how-to-buy" className="scroll-mt-28">
              <SubTitle title="How to buy" />
              <HowToBuy />
            </div>

            <div className="mt-16 grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
              <div id="faq" className="scroll-mt-28">
                <SubTitle title="FAQ" />
                <Faq />
              </div>
              <div className="space-y-12">
                <div id="contracts" className="scroll-mt-28">
                  <SubTitle title="Contracts" />
                  <Contracts />
                </div>
                <div>
                  <SubTitle title="Documents" />
                  <ul className="space-y-3">
                    <ResourceLink href={REPO} title="Source code" text="Contracts, interface and deployment, on GitHub." />
                    <ResourceLink
                      href={`${REPO}/blob/main/contracts/AUDIT_NOTES.md`}
                      title="Audit notes"
                      text="Design decisions and points to review in the contracts."
                    />
                  </ul>
                </div>
              </div>
            </div>
          </Section>
        </div>
      </main>

      <footer className="mt-8 border-t border-rule bg-night">
        <div className="mx-auto grid max-w-page gap-10 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div>
            <a href="#home" className="inline-flex items-center gap-2.5">
              <Logo />
              <span className="font-display text-xl">{name}</span>
            </a>
            <p className="mt-4 max-w-[36ch] text-sm leading-relaxed text-ink-2">
              The {data?.token.symbol ?? "USDV"} presale: tiered pricing, payment in USDT or ETH, gradual unlock after
              launch.
            </p>
          </div>
          <FooterColumn
            title="Platform"
            links={[
              {href: "#home", label: "Home"},
              {href: "#projects", label: "Projects"},
              {href: "#buy", label: "Buy"},
              {href: "#dashboard", label: "Dashboard"},
            ]}
          />
          <FooterColumn
            title="Resources"
            links={[
              {href: "#how-to-buy", label: "How to buy"},
              {href: "#faq", label: "FAQ"},
              {href: "#contracts", label: "Contracts"},
            ]}
          />
          <FooterColumn
            title="Developers"
            links={[
              {href: REPO, label: "Source code"},
              {href: `${REPO}/blob/main/contracts/AUDIT_NOTES.md`, label: "Audit notes"},
            ]}
          />
        </div>
        <div className="border-t border-rule">
          <p className="mx-auto max-w-page px-4 py-6 text-sm text-ink-2 sm:px-6">
            © {new Date().getFullYear()} {name}. All rights reserved.
          </p>
        </div>
      </footer>
      <Toasts />
    </>
  );
}

function Section({id, title, intro, children}: {id: string; title: string; intro?: string; children: ReactNode}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 pt-20 sm:pt-28">
      <div className="mb-10">
        <h2 id={`${id}-title`} className="section-title">
          {title}
        </h2>
        {intro && <p className="mt-3 max-w-[60ch] text-lg leading-relaxed text-ink-2">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function SubTitle({title, intro}: {title: string; intro?: string}) {
  return (
    <div className="mb-6">
      <h3 className="font-display text-2xl">{title}</h3>
      {intro && <p className="mt-2 max-w-[60ch] text-ink-2">{intro}</p>}
    </div>
  );
}

function ResourceLink({href, title, text}: {href: string; title: string; text: string}) {
  return (
    <li>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="block rounded-xl border border-rule bg-sheet px-4 py-3.5 transition-colors hover:border-foil/60 hover:bg-raised"
      >
        <span className="block font-semibold">
          {title}
          <span className="sr-only"> (opens in a new tab)</span>
        </span>
        <span className="mt-0.5 block text-sm text-ink-2">{text}</span>
      </a>
    </li>
  );
}

function FooterColumn({title, links}: {title: string; links: {href: string; label: string}[]}) {
  return (
    <div>
      <h2 className="mono-label">{title}</h2>
      <ul className="mt-4 space-y-2.5 text-[0.95rem]">
        {links.map((l) => (
          <li key={l.label}>
            <a
              href={l.href}
              className="text-ink-2 transition-colors hover:text-ink"
              {...(l.href.startsWith("http") ? {target: "_blank", rel: "noreferrer"} : {})}
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
