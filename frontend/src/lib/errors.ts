import {BaseError, ContractFunctionRevertedError, UserRejectedRequestError, formatUnits} from "viem";

const usd = (v: unknown) =>
  typeof v === "bigint"
    ? new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", currencyDisplay: "narrowSymbol"}).format(Number(formatUnits(v, 18)))
    : "";

/** Messages des erreurs du contrat Presale (et des jetons), du point de vue de l'utilisateur. */
const messages: Record<string, (args: readonly unknown[]) => string> = {
  SaleNotStarted: () => "The presale has not started yet.",
  SaleEnded: () => "The presale has ended.",
  SaleNotEnded: () => "The presale has not ended yet.",
  SaleSoldOut: () => "All tiers are sold out.",
  SaleAlreadyStarted: () => "The presale has already started: this setting is locked.",
  StablecoinNotAccepted: () => "This stablecoin is not accepted.",
  BelowMinimumPurchase: (a) => `Amount too low: the minimum purchase is ${usd(a[1])}.`,
  ExceedsWalletLimit: (a) => `This amount exceeds the ${usd(a[1])} limit per wallet.`,
  ExceedsHardCap: (a) => `This amount exceeds the hard cap (${usd(a[1])}).`,
  InsufficientSaleSupply: (a) =>
    `Not enough tokens left: reduce your purchase by at least ${usd(a[0])}.`,
  ZeroTokens: () => "This amount is too low to buy a single token.",
  SlippageExceeded: () =>
    "The price changed before confirmation (new tier or ETH price). Try the purchase again.",
  NativePaymentDisabled: () => "ETH payments are disabled.",
  InvalidOraclePrice: () => "The ETH price is unavailable.",
  StaleOraclePrice: () => "The ETH price is out of date. Try again later or pay with USDT.",
  NativeTransferFailed: () => "The ETH transfer failed.",
  FeeOnTransferNotSupported: () => "This token charges a transfer fee: it is not accepted.",
  ClaimNotStarted: () => "Claiming is not open yet.",
  ClaimAlreadyStarted: () => "Claiming is already open: the date can no longer change.",
  ClaimsDisabledRefundMode: () => "The soft cap was not reached: request a refund.",
  NothingToClaim: () => "No tokens to claim right now.",
  InsufficientSaleTokenBalance: () => "The contract does not hold enough tokens. Contact the project team.",
  RefundsNotAvailable: () => "Refunds are not open.",
  NothingToRefund: () => "Nothing to refund in this currency.",
  NotEscrowMode: () => "This presale does not use escrow.",
  SoftCapNotReached: () => "The soft cap has not been reached.",
  SoftCapLocked: () => "The soft cap is locked since the presale opened.",
  VestingLocked: () => "The vesting schedule is locked since the presale opened.",
  NothingToWithdraw: () => "Nothing to withdraw.",
  InvalidStageIndex: () => "This tier does not exist.",
  StageLocked: () => "This tier is current or past: it can no longer be changed.",
  InvalidTime: () => "Invalid date: check that start < end ≤ claim, and that it is in the future.",
  InvalidLimits: () => "Invalid limits: the minimum must be positive and below the maximum.",
  InvalidCaps: () => "Invalid caps: the hard cap must exceed the soft cap and the amount already raised.",
  EnforcedPause: () => "Purchases are paused.",
  ExpectedPause: () => "Purchases are not paused.",
  OwnableUnauthorizedAccount: () => "Only the contract owner can do this.",
  FaucetCooldown: (a) =>
    `Faucet already used: next request possible on ${new Intl.DateTimeFormat("en-US", {timeStyle: "short", dateStyle: "short"}).format(new Date(Number(a[0]) * 1000))}.`,
  ERC20InsufficientBalance: () => "Insufficient balance.",
  ERC20InsufficientAllowance: () => "Insufficient allowance: approve the amount first.",
};

/** Traduit une erreur de transaction ou d'appel en phrase lisible. */
export function explainError(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "Transaction rejected in the wallet.";
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && messages[name]) return messages[name](revert.data?.args ?? []);
      if (revert.reason) return revert.reason;
      if (name) return `The contract rejected the operation (${name}).`;
    }
    if (/insufficient funds/i.test(error.message)) return "Not enough ETH to pay for the transaction.";
    if (/nonce/i.test(error.message)) {
      return "Nonce out of sync: the network was probably reset. Clear the account activity in your wallet.";
    }
    return error.shortMessage;
  }
  if (error instanceof Error) {
    if ((error as {code?: number}).code === 4001) return "Transaction rejected in the wallet.";
    return error.message;
  }
  return "Unknown error.";
}
