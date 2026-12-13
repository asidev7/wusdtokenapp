import {useEffect, useState, type ReactNode} from "react";
import {Activity} from "./components/Activity";
import {AdminPanel} from "./components/AdminPanel";
import {BuyPanel} from "./components/BuyPanel";
import {Contracts} from "./components/Contracts";
import {DevTools} from "./components/DevTools";
import {Faq} from "./components/Faq";
import {Guilloche} from "./components/Guilloche";
import {Header} from "./components/Header";
import {Hero} from "./components/Hero";
import {HowToBuy} from "./components/HowToBuy";
import {MyTokens} from "./components/MyTokens";
import {Referral} from "./components/Referral";
import {Staircase} from "./components/Staircase";
import {Timeline} from "./components/Timeline";
import {Toasts} from "./components/Toasts";
import {usePresale} from "./hooks/usePresale";
import {useWallet} from "./hooks/useWallet";
import {chain, isDemoChain, isLocalChain} from "./lib/config";
import {fmtBps, fmtDuration, fmtUsd} from "./lib/format";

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

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-sheet focus:px-3 focus:py-2 focus:text-ink"
      >
        Aller au contenu
      </a>

      <div className="on-vault bg-vault text-on-vault">
        {isDemoChain && (
          <p className="border-b border-on-vault/10 bg-vault-2/70 text-sm text-on-vault-2">
            <span className="mx-auto block max-w-page px-4 py-2 sm:px-6">
              Démonstration sur un réseau de test : les USDT et {chain.nativeCurrency.symbol} utilisés n'ont aucune
              valeur, et le réseau repart de zéro chaque nuit.
            </span>
          </p>
        )}
        <Header />
      </div>

      <main id="main" tabIndex={-1} className="focus:outline-none">
        <div className="on-vault relative isolate overflow-hidden bg-vault text-on-vault">
          {/* Sur grand écran, la rosace se centre derrière le ticket d'achat (26rem de large, marge de 1,5rem). */}
          <Guilloche className="pointer-events-none absolute -right-[13rem] top-[-4rem] -z-10 w-[34rem] max-w-none sm:-right-[9rem] sm:w-[42rem] lg:left-[min(calc(50%_+_23.5rem),calc(100%_-_14.5rem))] lg:right-auto lg:top-[22rem] lg:w-[44rem] lg:-translate-x-1/2 lg:-translate-y-1/2" />
          <div className="mx-auto grid max-w-page grid-cols-1 gap-12 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16 lg:pb-24 lg:pt-12">
            <Hero />
            <div id="acheter" className="scroll-mt-6">
              <BuyPanel />
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-page px-4 sm:px-6">
          {error && (
            <p className="mt-8 rounded-md border border-danger/40 bg-sheet px-4 py-3 text-danger" role="alert">
              {error}
            </p>
          )}

          {data && (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-6 py-10 sm:grid-cols-4">
              <Term label="Au lancement" value={`${fmtBps(data.sale.tgeUnlockBps)} débloqués`} />
              <Term
                label="Ensuite"
                value={`${fmtDuration(data.sale.cliffDuration)} de pause, puis ${fmtDuration(data.sale.vestingDuration)} de déblocage continu`}
              />
              <Term
                label="Parrainage"
                value={`+${fmtBps(data.sale.refereeBonusBps)} pour le filleul, +${fmtBps(data.sale.referralBonusBps)} pour le parrain`}
              />
              <Term label="Achat" value={`De ${fmtUsd(data.sale.minPurchaseUsd)} à ${fmtUsd(data.sale.maxPurchasePerWallet)} par wallet`} />
            </dl>
          )}

          <Section
            id="paliers"
            title="Paliers de prix"
            intro="Le prix monte à chaque palier vendu. Les premiers paliers ajoutent un bonus en jetons à votre achat."
          >
            {data && <Staircase stages={data.stages} current={Number(data.sale.currentStage)} decimals={data.token.decimals} />}
          </Section>

          <Section
            id="calendrier"
            title="Calendrier"
            intro="De l'ouverture au déblocage complet. Les dates suivent l'heure de la chaîne."
          >
            <Timeline />
          </Section>

          <Section id="comment-acheter" title="Comment acheter">
            <HowToBuy />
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

          <section id="questions" className="grid scroll-mt-6 gap-14 border-t border-rule py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-20">
            <div>
              <h2 className="section-title">Questions fréquentes</h2>
              <div className="mt-8">
                <Faq />
              </div>
            </div>
            <div>
              <h2 className="section-title">Contrats</h2>
              <div className="mt-8">
                <Contracts />
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="on-vault bg-vault text-on-vault-2">
        <div className="mx-auto grid max-w-page gap-6 px-4 py-10 text-sm leading-relaxed sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-12 sm:px-6">
          <p className="font-semibold text-on-vault">
            {data ? `${data.token.name} (${data.token.symbol})` : "Prévente"}
          </p>
          <p className="max-w-[72ch]">
            Acheter des jetons comporte un risque de perte totale. Rien sur cette page n'est un conseil en
            investissement. Les jetons achetés sont réclamables après le lancement, selon le calendrier publié plus haut.
          </p>
        </div>
      </footer>
      <Toasts />
    </>
  );
}

function Section({id, title, intro, children}: {id: string; title: string; intro?: string; children: ReactNode}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-rule py-16 sm:py-20">
      <div className="mb-10 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-end lg:gap-12">
        <h2 id={`${id}-title`} className="section-title">
          {title}
        </h2>
        {intro && <p className="max-w-[60ch] text-lg leading-relaxed text-ink-2">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function Term({label, value}: {label: string; value: string}) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-1 font-semibold leading-snug">{value}</dd>
    </div>
  );
}
