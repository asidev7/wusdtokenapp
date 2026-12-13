import {BaseError, ContractFunctionRevertedError, UserRejectedRequestError, formatUnits} from "viem";

const usd = (v: unknown) =>
  typeof v === "bigint"
    ? new Intl.NumberFormat("fr-FR", {style: "currency", currency: "USD", currencyDisplay: "narrowSymbol"}).format(Number(formatUnits(v, 18)))
    : "";

/** Messages des erreurs du contrat Presale (et des jetons), du point de vue de l'utilisateur. */
const messages: Record<string, (args: readonly unknown[]) => string> = {
  SaleNotStarted: () => "La prévente n'a pas encore commencé.",
  SaleEnded: () => "La prévente est terminée.",
  SaleNotEnded: () => "La prévente n'est pas encore terminée.",
  SaleSoldOut: () => "Tous les paliers sont vendus.",
  SaleAlreadyStarted: () => "La prévente a déjà commencé : ce réglage est figé.",
  StablecoinNotAccepted: () => "Ce stablecoin n'est pas accepté.",
  BelowMinimumPurchase: (a) => `Montant trop faible : l'achat minimum est de ${usd(a[1])}.`,
  ExceedsWalletLimit: (a) => `Ce montant dépasse la limite de ${usd(a[1])} par wallet.`,
  ExceedsHardCap: (a) => `Ce montant dépasse l'objectif maximal de collecte (${usd(a[1])}).`,
  InsufficientSaleSupply: (a) =>
    `Il ne reste pas assez de jetons : réduisez votre achat d'au moins ${usd(a[0])}.`,
  ZeroTokens: () => "Ce montant est trop faible pour acheter un jeton.",
  SlippageExceeded: () =>
    "Le prix a changé avant la confirmation (changement de palier ou du cours). Relancez l'achat.",
  NativePaymentDisabled: () => "Le paiement en ETH est désactivé.",
  InvalidOraclePrice: () => "Le cours de l'ETH est indisponible.",
  StaleOraclePrice: () => "Le cours de l'ETH n'est plus à jour. Réessayez plus tard ou payez en USDT.",
  NativeTransferFailed: () => "L'envoi d'ETH a échoué.",
  FeeOnTransferNotSupported: () => "Ce jeton prélève des frais de transfert : il n'est pas accepté.",
  ClaimNotStarted: () => "Les réclamations ne sont pas encore ouvertes.",
  ClaimAlreadyStarted: () => "Les réclamations sont déjà ouvertes : la date ne peut plus changer.",
  ClaimsDisabledRefundMode: () => "L'objectif minimal n'a pas été atteint : demandez un remboursement.",
  NothingToClaim: () => "Aucun jeton à réclamer pour le moment.",
  InsufficientSaleTokenBalance: () => "Le contrat n'a pas assez de jetons. Contactez l'équipe du projet.",
  RefundsNotAvailable: () => "Les remboursements ne sont pas ouverts.",
  NothingToRefund: () => "Rien à rembourser dans cette devise.",
  NotEscrowMode: () => "Cette prévente n'utilise pas de séquestre.",
  SoftCapNotReached: () => "L'objectif minimal n'est pas atteint.",
  SoftCapLocked: () => "L'objectif minimal est figé depuis l'ouverture de la prévente.",
  VestingLocked: () => "Le calendrier de déblocage est figé depuis l'ouverture de la prévente.",
  NothingToWithdraw: () => "Rien à retirer.",
  InvalidStageIndex: () => "Ce palier n'existe pas.",
  StageLocked: () => "Ce palier est en cours ou passé : il ne peut plus être modifié.",
  InvalidTime: () => "Date invalide : vérifiez l'ordre ouverture < fin ≤ réclamation, et qu'elle est dans le futur.",
  InvalidLimits: () => "Limites invalides : le minimum doit être positif et inférieur au maximum.",
  InvalidCaps: () => "Objectifs invalides : le maximum doit dépasser l'objectif minimal et le montant déjà collecté.",
  EnforcedPause: () => "Les achats sont en pause.",
  ExpectedPause: () => "Les achats ne sont pas en pause.",
  OwnableUnauthorizedAccount: () => "Seul le propriétaire du contrat peut faire cette action.",
  FaucetCooldown: (a) =>
    `Robinet déjà utilisé : prochain envoi possible le ${new Intl.DateTimeFormat("fr-FR", {timeStyle: "short", dateStyle: "short"}).format(new Date(Number(a[0]) * 1000))}.`,
  ERC20InsufficientBalance: () => "Solde insuffisant.",
  ERC20InsufficientAllowance: () => "Autorisation insuffisante : autorisez d'abord le montant.",
};

/** Traduit une erreur de transaction ou d'appel en phrase lisible. */
export function explainError(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "Transaction annulée dans le wallet.";
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && messages[name]) return messages[name](revert.data?.args ?? []);
      if (revert.reason) return revert.reason;
      if (name) return `Le contrat a refusé l'opération (${name}).`;
    }
    if (/insufficient funds/i.test(error.message)) return "Solde d'ETH insuffisant pour payer la transaction.";
    if (/nonce/i.test(error.message)) {
      return "Nonce désynchronisé : le nœud local a sans doute redémarré. Réinitialisez l'activité du compte dans votre wallet.";
    }
    return error.shortMessage;
  }
  if (error instanceof Error) {
    if ((error as {code?: number}).code === 4001) return "Transaction annulée dans le wallet.";
    return error.message;
  }
  return "Erreur inconnue.";
}
