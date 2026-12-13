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
import {chain, isDemoChain, isLocalChain, networkLabel} from "./lib/config";

const REPO = "https://github.com/asidev7/wusdtokenapp";

type TabId = "tokens" | "referral" | "activity" | "admin" | "dev";

export default function App() {
  const {data, error} = usePresale();
  const {account} = useWallet();
  const isOwner = !!account && !!data && account.toLowerCase() === data.owner.toLowerCase();

  const tabs: {id: TabId; label: string}[] = [
    {id: "tokens", label: "Mes jetons"},
    {id: "referral", label: "Parrainage"},
    {id: "activity", label: "Derniers achats"},
    ...(isOwner ? [{id: "admin" as const, label: "Administration"}] : []),
    ...(isLocalChain ? [{id: "dev" as const, label: "Outils de test"}] : []),
  ];
  const [tab, setTab] = useState<TabId>("tokens");
  useEffect(() => {
    if (!tabs.some((t) => t.id === tab)) setTab("tokens");
  }, [tabs, tab]);

  useEffect(() => {
    if (data) document.title = `Prévente ${data.token.name} (${data.token.symbol})`;
  }, [data?.token.name, data?.token.symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = data?.token.name ?? "MonToken";

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-sheet focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>

      {isDemoChain && (
        <p className="border-b border-rule/70 bg-note/15 text-sm text-ink">
          <span className="mx-auto block max-w-page px-4 py-2 sm:px-6">
            Démonstration sur un réseau de test : les USDT et {chain.nativeCurrency.symbol} utilisés n'ont aucune valeur,
            et le réseau repart de zéro chaque nuit.
          </span>
        </p>
      )}
      <Header />

      <main id="main" tabIndex={-1} className="focus:outline-none">
        <Hero />

        <div className="mx-auto max-w-page px-4 sm:px-6">
          {error && (
            <p className="mt-8 rounded-lg border border-danger/50 bg-sheet px-4 py-3 text-danger" role="alert">
              {error}
            </p>
          )}

          <Section id="projets" title="Projets" intro="La prévente en cours sur la plateforme, lue en direct sur la chaîne.">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start">
              <ProjectCard />
              <div id="acheter" className="scroll-mt-28 lg:sticky lg:top-24">
                <BuyPanel />
              </div>
            </div>

            <div className="mt-16">
              <SubTitle title="Paliers de prix" intro="Le prix monte à chaque palier vendu. Les premiers paliers ajoutent un bonus en jetons." />
              <div className="rounded-2xl border border-rule bg-sheet p-5 sm:p-7">
                {data && <Staircase stages={data.stages} current={Number(data.sale.currentStage)} decimals={data.token.decimals} />}
              </div>
            </div>

            <div className="mt-16">
              <SubTitle title="Calendrier" intro="De l'ouverture au déblocage complet. Les dates suivent l'heure de la chaîne." />
              <div className="rounded-2xl border border-rule bg-sheet p-5 sm:p-7">
                <Timeline />
              </div>
            </div>
          </Section>

          <Section id="espace" title="Mon espace" intro="Vos jetons, leur déblocage, votre lien de parrainage et les derniers achats.">
            <div role="tablist" aria-label="Mon espace" className="-mx-4 flex gap-1 overflow-x-auto border-b border-rule px-4 sm:mx-0 sm:px-0">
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

          <Section id="ressources" title="Ressources" intro="Tout ce qu'il faut pour acheter, suivre et vérifier la prévente.">
            <div id="comment-acheter" className="scroll-mt-28">
              <SubTitle title="Comment acheter" />
              <HowToBuy />
            </div>

            <div className="mt-16 grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
              <div id="questions" className="scroll-mt-28">
                <SubTitle title="Questions fréquentes" />
                <Faq />
              </div>
              <div className="space-y-12">
                <div id="contrats" className="scroll-mt-28">
                  <SubTitle title="Contrats" />
                  <Contracts />
                </div>
                <div>
                  <SubTitle title="Documents" />
                  <ul className="space-y-3">
                    <ResourceLink href={REPO} title="Code source" text="Contrats, interface et déploiement, sur GitHub." />
                    <ResourceLink
                      href={`${REPO}/blob/main/contracts/AUDIT_NOTES.md`}
                      title="Notes d'audit"
                      text="Choix de conception et points à vérifier des contrats."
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
            <a href="#accueil" className="inline-flex items-center gap-2.5">
              <Logo />
              <span className="font-display text-xl">{name}</span>
            </a>
            <p className="mt-4 max-w-[36ch] text-sm leading-relaxed text-ink-2">
              Prévente du jeton {data?.token.symbol ?? "MTK"} : prix par paliers, paiement en USDT ou en ETH, déblocage
              progressif après le lancement.
            </p>
            {isLocalChain && (
              <p className="mono-label mt-5 inline-flex items-center gap-2 rounded-lg border border-rule px-2.5 py-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-sun" aria-hidden="true" />
                {networkLabel}, identifiant de chaîne {chain.id}
              </p>
            )}
          </div>
          <FooterColumn
            title="Plateforme"
            links={[
              {href: "#accueil", label: "Accueil"},
              {href: "#projets", label: "Projets"},
              {href: "#acheter", label: "Acheter"},
              {href: "#espace", label: "Mon espace"},
            ]}
          />
          <FooterColumn
            title="Ressources"
            links={[
              {href: "#comment-acheter", label: "Comment acheter"},
              {href: "#questions", label: "Questions fréquentes"},
              {href: "#contrats", label: "Contrats"},
            ]}
          />
          <FooterColumn
            title="Développeurs"
            links={[
              {href: REPO, label: "Code source"},
              {href: `${REPO}/blob/main/contracts/AUDIT_NOTES.md`, label: "Notes d'audit"},
            ]}
          />
        </div>
        <div className="border-t border-rule">
          <div className="mx-auto flex max-w-page flex-col gap-3 px-4 py-6 text-sm text-ink-2 sm:px-6 lg:flex-row lg:justify-between lg:gap-10">
            <p className="shrink-0">© {new Date().getFullYear()} {name}. Tous droits réservés.</p>
            <p className="max-w-[80ch] lg:text-right">
              Acheter des jetons comporte un risque de perte totale. Rien sur ce site n'est un conseil en investissement.
            </p>
          </div>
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
          <span className="sr-only"> (s'ouvre dans un nouvel onglet)</span>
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
