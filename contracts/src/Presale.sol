// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";

/// @title Presale — prévente d'un jeton ERC-20 payée en stablecoins (USDT/USDC) ou en monnaie native
/// @notice Principe : les jetons ne sont PAS envoyés au moment de l'achat. Le contrat enregistre le montant dû
///         à chaque acheteur ; les jetons sont réclamés (claim) après le TGE selon un calendrier de déblocage
///         (part débloquée au TGE, période de blocage « cliff », puis déblocage linéaire).
///
///         Deux modes de gestion des fonds, choisis au déploiement et immuables :
///         - `Direct` : les paiements partent immédiatement vers la trésorerie. Pas de remboursement possible.
///         - `Escrow` : les paiements restent dans le contrat. Si le soft cap n'est pas atteint à la fin de la
///           prévente, chaque acheteur peut se faire rembourser ; sinon le propriétaire envoie les fonds
///           vers la trésorerie.
///
/// @dev Conventions numériques :
///      - Les montants en dollars (« usd ») sont normalisés sur 18 décimales, quelles que soient les décimales
///        du stablecoin (6 pour l'USDT Ethereum, 18 pour l'USDT BSC).
///      - `Stage.price` est le prix d'UN jeton entier, en dollars à 18 décimales (0,01 USD = 1e16).
///      - Le stock d'une étape (`tokensAvailable`) couvre TOUS les jetons émis par un achat dans cette étape :
///        jetons de base + bonus d'étape + bonus filleul + récompense du parrain. Ainsi, la somme des jetons dus
///        ne peut jamais dépasser la somme des stocks d'étapes (l'allocation de prévente).
///      - Tous les arrondis se font en faveur du contrat (jetons arrondis à l'inférieur, coût au supérieur).
///
///      Sécurité : `ReentrancyGuard` sur toutes les fonctions qui déplacent des fonds, `SafeERC20` partout,
///      motif Checks-Effects-Interactions, aucune boucle sur les acheteurs (seule boucle : les étapes, max. 20),
///      aucune fonction d'administration ne peut modifier le solde dû à un acheteur.
contract Presale is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------------------------------

    /// @notice Mode de gestion des fonds collectés (immuable).
    enum FundsMode {
        Direct,
        Escrow
    }

    /// @notice Étape de prévente.
    /// @param price Prix d'un jeton entier en dollars (18 décimales).
    /// @param tokensAvailable Stock de l'étape, en unités de base du jeton (bonus et parrainage compris).
    /// @param tokensSold Jetons déjà attribués dans l'étape.
    /// @param bonusBps Bonus de l'étape en points de base (1 000 = 10 %).
    struct Stage {
        uint256 price;
        uint256 tokensAvailable;
        uint256 tokensSold;
        uint16 bonusBps;
    }

    /// @notice Paramètres d'une étape, tels que fournis par l'administrateur.
    struct StageConfig {
        uint256 price;
        uint256 tokensAvailable;
        uint16 bonusBps;
    }

    /// @notice Résultat détaillé d'une simulation d'achat (identique au calcul réel de l'achat).
    /// @param usdAmount Montant payé, converti en dollars (18 décimales).
    /// @param baseTokens Jetons achetés hors bonus.
    /// @param stageBonusTokens Bonus d'étape.
    /// @param referralBonusTokens Bonus de parrainage versé à l'acheteur (filleul).
    /// @param buyerTokens Total crédité à l'acheteur = base + bonus d'étape + bonus filleul.
    /// @param referrerReward Récompense créditée au parrain.
    /// @param unfilledUsd Montant (USD) qui ne peut pas être servi faute de stock. Un achat réel échoue si > 0.
    /// @param startStage Étape au début de l'achat.
    /// @param endStage Étape courante après l'achat (peut être > startStage si l'achat chevauche des étapes).
    /// @param referrer Parrain effectivement retenu (adresse zéro si aucun).
    struct Quote {
        uint256 usdAmount;
        uint256 baseTokens;
        uint256 stageBonusTokens;
        uint256 referralBonusTokens;
        uint256 buyerTokens;
        uint256 referrerReward;
        uint256 unfilledUsd;
        uint256 startStage;
        uint256 endStage;
        address referrer;
    }

    /// @notice État public complet de la prévente, renvoyé en un seul appel par `saleInfo()`.
    struct SaleInfo {
        address saleToken;
        address treasury;
        FundsMode fundsMode;
        uint64 startTime;
        uint64 endTime;
        uint64 claimStartTime;
        uint256 currentStage;
        uint256 stageCount;
        uint256 currentPrice;
        uint256 minPurchaseUsd;
        uint256 maxPurchasePerWallet;
        uint256 softCap;
        uint256 hardCap;
        uint256 totalRaisedUsd;
        uint256 totalTokensSold;
        uint256 totalTokensClaimed;
        uint256 tokenBalance;
        uint256 remainingTokens;
        uint16 tgeUnlockBps;
        uint64 cliffDuration;
        uint64 vestingDuration;
        uint16 referralBonusBps;
        uint16 refereeBonusBps;
        address priceFeed;
        bool paused;
        bool active;
        bool ended;
        bool refundsEnabled;
    }

    /// @notice Situation d'un acheteur, renvoyée en un seul appel par `getUserInfo()`.
    struct UserInfo {
        uint256 purchasedTokens;
        uint256 claimedTokens;
        uint256 claimableTokens;
        uint256 vestedTokens;
        uint256 contributedUsd;
        address referrer;
        uint256 referralCount;
        uint256 referralRewards;
    }

    /// @dev Résultat du remplissage d'une étape lors d'un calcul d'achat.
    struct Chunk {
        uint256 base;
        uint256 stageBonus;
        uint256 refereeBonus;
        uint256 referrerReward;
        uint256 total;
        uint256 cost;
        bool exhausted;
    }

    // ---------------------------------------------------------------------------------------------
    // Constantes
    // ---------------------------------------------------------------------------------------------

    /// @notice Dénominateur des points de base (100 % = 10 000).
    uint256 public constant BPS = 10_000;
    /// @notice Nombre de décimales de la base interne en dollars.
    uint8 public constant USD_DECIMALS = 18;
    /// @notice Nombre maximal d'étapes (borne la seule boucle du contrat).
    uint256 public constant MAX_STAGES = 20;
    /// @notice Bonus d'étape maximal : 50 %.
    uint16 public constant MAX_STAGE_BONUS_BPS = 5_000;
    /// @notice Bonus de parrainage maximal (parrain ou filleul) : 20 %.
    uint16 public constant MAX_REFERRAL_BPS = 2_000;
    /// @notice Durée maximale du cliff et de la période de déblocage linéaire.
    uint64 public constant MAX_VESTING_PERIOD = 5 * 365 days;
    /// @notice Ancienneté maximale autorisée pour le paramètre de fraîcheur de l'oracle.
    uint32 public constant MAX_PRICE_AGE_LIMIT = 2 days;
    /// @notice Clé utilisée pour la monnaie native (BNB/ETH) dans les mappings par devise.
    address public constant NATIVE = address(0);

    // ---------------------------------------------------------------------------------------------
    // Stockage
    // ---------------------------------------------------------------------------------------------

    /// @notice Jeton vendu.
    IERC20 public immutable saleToken;
    /// @notice 10^décimales du jeton vendu.
    uint256 public immutable tokenUnit;
    /// @notice Mode de gestion des fonds (immuable).
    FundsMode public immutable fundsMode;

    /// @notice Adresse qui reçoit les fonds collectés (multisig recommandé).
    address public treasury;

    /// @notice Stablecoins acceptés.
    mapping(address => bool) public acceptedStablecoins;
    /// @notice Décimales lues sur chaque stablecoin au moment de son ajout.
    mapping(address => uint8) public stablecoinDecimals;

    /// @notice Étapes de prévente.
    Stage[] public stages;
    /// @notice Index de l'étape en cours (== nombre d'étapes lorsque tout est vendu).
    uint256 public currentStage;

    /// @notice Achat minimal par transaction, en dollars (18 décimales).
    uint256 public minPurchaseUsd;
    /// @notice Contribution maximale cumulée par wallet, en dollars (18 décimales).
    uint256 public maxPurchasePerWallet;
    /// @notice Objectif plancher (mode Escrow : en dessous, remboursement possible).
    uint256 public softCap;
    /// @notice Objectif maximal de collecte.
    uint256 public hardCap;
    /// @notice Total collecté, en dollars (18 décimales).
    uint256 public totalRaisedUsd;

    /// @notice Début de la prévente (horodatage Unix).
    uint64 public startTime;
    /// @notice Fin de la prévente (horodatage Unix, exclusive).
    uint64 public endTime;
    /// @notice Ouverture des réclamations (TGE).
    uint64 public claimStartTime;

    /// @notice Part débloquée au TGE, en points de base.
    uint16 public tgeUnlockBps;
    /// @notice Durée du blocage après le TGE avant le début du déblocage linéaire.
    uint64 public cliffDuration;
    /// @notice Durée du déblocage linéaire du reste (0 = tout est débloqué à la fin du cliff).
    uint64 public vestingDuration;

    /// @notice Total des jetons dus (acheteurs + parrains), bonus compris.
    uint256 public totalTokensSold;
    /// @notice Total des jetons déjà réclamés.
    uint256 public totalTokensClaimed;
    /// @notice Total des jetons déposés via `depositSaleTokens` (information).
    uint256 public totalTokensDeposited;

    /// @notice Jetons dus à chaque adresse (achats, bonus et récompenses de parrainage).
    mapping(address => uint256) public purchasedTokens;
    /// @notice Jetons déjà réclamés par chaque adresse.
    mapping(address => uint256) public claimedTokens;
    /// @notice Contribution cumulée de chaque adresse, en dollars (18 décimales).
    mapping(address => uint256) public contributedUsd;

    /// @notice Parrain de chaque acheteur (fixé définitivement lors de son premier achat).
    mapping(address => address) public referrerOf;
    /// @notice Nombre de filleuls de chaque parrain.
    mapping(address => uint256) public referralCount;
    /// @notice Jetons gagnés par chaque parrain grâce à ses filleuls.
    mapping(address => uint256) public referralRewards;
    /// @notice Récompense du parrain, en points de base des jetons de base du filleul.
    uint16 public referralBonusBps;
    /// @notice Bonus accordé au filleul, en points de base de ses jetons de base.
    uint16 public refereeBonusBps;

    /// @notice Montant payé par acheteur et par devise (mode Escrow uniquement, sert aux remboursements).
    mapping(address => mapping(address => uint256)) public paidAmount;
    /// @notice Fonds détenus en séquestre par devise (mode Escrow uniquement).
    mapping(address => uint256) public escrowedBalance;

    /// @notice Flux de prix Chainlink de la monnaie native en USD (adresse zéro = paiement natif désactivé).
    AggregatorV3Interface public priceFeed;
    /// @notice Décimales du flux de prix.
    uint8 public priceFeedDecimals;
    /// @notice Ancienneté maximale acceptée d'un prix de l'oracle, en secondes.
    uint32 public maxPriceAge;

    // ---------------------------------------------------------------------------------------------
    // Événements
    // ---------------------------------------------------------------------------------------------

    /// @notice Achat enregistré.
    /// @param buyer Acheteur.
    /// @param paymentToken Devise de paiement (adresse zéro = monnaie native).
    /// @param amountPaid Montant payé, dans les décimales de la devise.
    /// @param usdAmount Montant payé converti en dollars (18 décimales).
    /// @param tokensBought Jetons crédités à l'acheteur (bonus compris).
    /// @param stage Étape au moment de l'achat.
    /// @param referrer Parrain retenu (adresse zéro si aucun).
    event TokensPurchased(
        address indexed buyer,
        address indexed paymentToken,
        uint256 amountPaid,
        uint256 usdAmount,
        uint256 tokensBought,
        uint256 stage,
        address indexed referrer
    );
    /// @notice Un parrain a été associé à un acheteur.
    event ReferrerSet(address indexed buyer, address indexed referrer);
    /// @notice Un parrain a été crédité d'une récompense.
    event ReferralRewarded(address indexed referrer, address indexed buyer, uint256 tokens);
    /// @notice Jetons réclamés.
    event TokensClaimed(address indexed account, uint256 amount);
    /// @notice Remboursement effectué (mode Escrow, soft cap non atteint).
    event Refunded(address indexed account, address indexed paymentToken, uint256 amount);

    /// @notice Les étapes ont été entièrement redéfinies.
    event StagesSet(uint256 count);
    /// @notice Une étape a été créée ou modifiée.
    event StageUpdated(uint256 indexed index, uint256 price, uint256 tokensAvailable, uint16 bonusBps);
    /// @notice L'étape courante a changé.
    event StageAdvanced(uint256 indexed fromStage, uint256 indexed toStage);
    /// @notice Les dates de prévente ont changé.
    event SaleTimesUpdated(uint64 startTime, uint64 endTime);
    /// @notice La date d'ouverture des réclamations a changé.
    event ClaimStartTimeUpdated(uint64 claimStartTime);
    /// @notice Les limites d'achat ont changé.
    event PurchaseLimitsUpdated(uint256 minPurchaseUsd, uint256 maxPurchasePerWallet);
    /// @notice Les objectifs de collecte ont changé.
    event CapsUpdated(uint256 softCap, uint256 hardCap);
    /// @notice Le calendrier de déblocage a changé.
    event VestingUpdated(uint16 tgeUnlockBps, uint64 cliffDuration, uint64 vestingDuration);
    /// @notice Les paramètres de parrainage ont changé.
    event ReferralConfigUpdated(uint16 referralBonusBps, uint16 refereeBonusBps);
    /// @notice Un stablecoin a été accepté ou retiré.
    event StablecoinUpdated(address indexed token, bool accepted, uint8 decimals);
    /// @notice La trésorerie a changé.
    event TreasuryUpdated(address indexed previousTreasury, address indexed newTreasury);
    /// @notice Le flux de prix de la monnaie native a changé.
    event PriceFeedUpdated(address indexed feed, uint32 maxPriceAge);
    /// @notice Jetons de prévente déposés dans le contrat.
    event SaleTokensDeposited(address indexed from, uint256 amount);
    /// @notice Jetons invendus retirés après la fin de la prévente.
    event UnsoldTokensWithdrawn(address indexed to, uint256 amount);
    /// @notice Fonds séquestrés envoyés à la trésorerie (mode Escrow, soft cap atteint).
    event RaisedFundsWithdrawn(address indexed paymentToken, address indexed to, uint256 amount);
    /// @notice Jetons envoyés par erreur sur le contrat récupérés.
    event ERC20Recovered(address indexed token, address indexed to, uint256 amount);

    // ---------------------------------------------------------------------------------------------
    // Erreurs
    // ---------------------------------------------------------------------------------------------

    error ZeroAddress();
    error ZeroAmount();
    error SaleNotStarted();
    error SaleEnded();
    error SaleNotEnded();
    error SaleSoldOut();
    error SaleAlreadyStarted();
    error StablecoinNotAccepted(address token);
    error InvalidStablecoin();
    error BelowMinimumPurchase(uint256 usdAmount, uint256 minimum);
    error ExceedsWalletLimit(uint256 newTotal, uint256 maximum);
    error ExceedsHardCap(uint256 newTotal, uint256 hardCap);
    error InsufficientSaleSupply(uint256 unfilledUsd);
    error ZeroTokens();
    error SlippageExceeded(uint256 tokensOut, uint256 minTokensOut);
    error NativePaymentDisabled();
    error InvalidOraclePrice();
    error StaleOraclePrice(uint256 updatedAt);
    error NativeTransferFailed();
    error FeeOnTransferNotSupported();
    error ClaimNotStarted();
    error ClaimAlreadyStarted();
    error ClaimsDisabledRefundMode();
    error NothingToClaim();
    error InsufficientSaleTokenBalance(uint256 balance, uint256 required);
    error RefundsNotAvailable();
    error NothingToRefund();
    error NotEscrowMode();
    error SoftCapNotReached();
    error SoftCapLocked();
    error VestingLocked();
    error NothingToWithdraw();
    error CannotRecoverSaleToken();
    error InsufficientRecoverableBalance(uint256 available);
    error InvalidStageCount();
    error InvalidStageIndex();
    error InvalidStageConfig();
    error StageLocked(uint256 index);
    error InvalidTime();
    error InvalidLimits();
    error InvalidCaps();
    error InvalidVesting();
    error InvalidReferralConfig();
    error InvalidPriceFeed();
    error RenounceOwnershipDisabled();

    // ---------------------------------------------------------------------------------------------
    // Constructeur
    // ---------------------------------------------------------------------------------------------

    /// @param saleToken_ Jeton vendu (ses décimales sont lues ici).
    /// @param treasury_ Trésorerie qui reçoit les fonds.
    /// @param initialOwner Propriétaire initial. En production : transférer à un multisig Safe
    ///        (`transferOwnership` puis `acceptOwnership` depuis le Safe).
    /// @param fundsMode_ `Direct` (fonds envoyés immédiatement) ou `Escrow` (séquestre + remboursement).
    constructor(IERC20 saleToken_, address treasury_, address initialOwner, FundsMode fundsMode_)
        Ownable(initialOwner)
    {
        if (address(saleToken_) == address(0) || treasury_ == address(0)) revert ZeroAddress();
        saleToken = saleToken_;
        tokenUnit = 10 ** IERC20Metadata(address(saleToken_)).decimals();
        treasury = treasury_;
        fundsMode = fundsMode_;
        emit TreasuryUpdated(address(0), treasury_);
    }

    // ---------------------------------------------------------------------------------------------
    // Achats
    // ---------------------------------------------------------------------------------------------

    /// @notice Achète des jetons avec un stablecoin accepté. L'acheteur doit avoir approuvé `amount` au préalable.
    /// @param stablecoin Adresse du stablecoin (USDT, USDC…).
    /// @param amount Montant payé, dans les décimales du stablecoin.
    /// @param referrer Parrain proposé (adresse zéro si aucun). Ignoré s'il est invalide ou si l'acheteur
    ///        a déjà acheté : le parrain est fixé définitivement au premier achat.
    /// @param minTokensOut Protection contre le glissement : l'achat échoue si l'acheteur reçoit moins.
    /// @return tokens Jetons crédités à l'acheteur (bonus compris).
    function buyWithStablecoin(address stablecoin, uint256 amount, address referrer, uint256 minTokensOut)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 tokens)
    {
        uint256 usd = _toUsd(amount, _decimalsOf(stablecoin));
        tokens = _purchase(msg.sender, stablecoin, amount, usd, referrer);
        if (tokens < minTokensOut) revert SlippageExceeded(tokens, minTokensOut);

        IERC20 coin = IERC20(stablecoin);
        if (fundsMode == FundsMode.Escrow) {
            uint256 balanceBefore = coin.balanceOf(address(this));
            coin.safeTransferFrom(msg.sender, address(this), amount);
            if (coin.balanceOf(address(this)) - balanceBefore != amount) revert FeeOnTransferNotSupported();
        } else {
            coin.safeTransferFrom(msg.sender, treasury, amount);
        }
    }

    /// @notice Achète des jetons avec la monnaie native (BNB/ETH), au prix de l'oracle Chainlink.
    /// @param referrer Parrain proposé (voir `buyWithStablecoin`).
    /// @param minTokensOut Protection contre le glissement (variation du prix de l'oracle ou changement d'étape).
    /// @return tokens Jetons crédités à l'acheteur (bonus compris).
    function buyWithNative(address referrer, uint256 minTokensOut)
        external
        payable
        nonReentrant
        whenNotPaused
        returns (uint256 tokens)
    {
        uint256 usd = _nativeToUsd(msg.value);
        tokens = _purchase(msg.sender, NATIVE, msg.value, usd, referrer);
        if (tokens < minTokensOut) revert SlippageExceeded(tokens, minTokensOut);

        if (fundsMode == FundsMode.Direct) _sendNative(treasury, msg.value);
    }

    // ---------------------------------------------------------------------------------------------
    // Réclamation et remboursement
    // ---------------------------------------------------------------------------------------------

    /// @notice Réclame tous les jetons débloqués et non encore réclamés.
    /// @dev Volontairement non soumis à la pause : l'administrateur ne peut pas bloquer les réclamations.
    function claim() external nonReentrant {
        if (claimStartTime == 0 || block.timestamp < claimStartTime) revert ClaimNotStarted();
        if (refundsEnabled()) revert ClaimsDisabledRefundMode();

        uint256 vested = vestedOf(msg.sender);
        uint256 alreadyClaimed = claimedTokens[msg.sender];
        if (vested <= alreadyClaimed) revert NothingToClaim();
        uint256 amount = vested - alreadyClaimed;
        uint256 balance = saleToken.balanceOf(address(this));
        if (balance < amount) revert InsufficientSaleTokenBalance(balance, amount);

        claimedTokens[msg.sender] += amount;
        totalTokensClaimed += amount;

        saleToken.safeTransfer(msg.sender, amount);
        emit TokensClaimed(msg.sender, amount);
    }

    /// @notice Rembourse la totalité de ce que l'appelant a payé dans une devise donnée.
    ///         Possible uniquement en mode Escrow, après la fin de la prévente, si le soft cap n'est pas atteint.
    ///         Un acheteur ayant payé en plusieurs devises appelle cette fonction une fois par devise.
    /// @dev Volontairement non soumis à la pause. Annule aussi les jetons dus à l'appelant.
    /// @param paymentToken Devise à rembourser (adresse zéro = monnaie native).
    function refund(address paymentToken) external nonReentrant {
        if (!refundsEnabled()) revert RefundsNotAvailable();
        uint256 amount = paidAmount[msg.sender][paymentToken];
        if (amount == 0) revert NothingToRefund();

        paidAmount[msg.sender][paymentToken] = 0;
        escrowedBalance[paymentToken] -= amount;
        uint256 owed = purchasedTokens[msg.sender];
        if (owed != 0) {
            purchasedTokens[msg.sender] = 0;
            totalTokensSold -= owed;
        }

        _transferOut(paymentToken, msg.sender, amount);
        emit Refunded(msg.sender, paymentToken, amount);
    }

    // ---------------------------------------------------------------------------------------------
    // Lecture (frontend)
    // ---------------------------------------------------------------------------------------------

    /// @notice Simule un achat en stablecoin sans parrainage. Utilisée par le simulateur du site pour garantir
    ///         que l'affichage correspond exactement au calcul du contrat.
    /// @dev Échoue (`InsufficientSaleSupply`) si le stock restant ne permet pas de servir tout le montant,
    ///      exactement comme le ferait un achat réel. Ne vérifie pas les limites (min/max/hard cap) ni les dates.
    /// @return tokens Jetons qui seraient crédités (bonus compris).
    /// @return bonus Part de bonus d'étape incluse dans `tokens`.
    function quoteTokens(address stablecoin, uint256 amount) external view returns (uint256 tokens, uint256 bonus) {
        (Quote memory q,) = _quote(_toUsd(amount, _decimalsOf(stablecoin)), false);
        if (q.unfilledUsd != 0) revert InsufficientSaleSupply(q.unfilledUsd);
        return (q.buyerTokens, q.stageBonusTokens);
    }

    /// @notice Simulation détaillée d'un achat pour un acheteur donné, parrainage compris.
    /// @param buyer Acheteur (sert à déterminer le parrain retenu).
    /// @param paymentToken Stablecoin accepté, ou adresse zéro pour la monnaie native.
    /// @param amount Montant payé, dans les décimales de la devise.
    /// @param referrer Parrain proposé.
    function previewPurchase(address buyer, address paymentToken, uint256 amount, address referrer)
        external
        view
        returns (Quote memory q)
    {
        uint256 usd =
            paymentToken == NATIVE ? _nativeToUsd(amount) : _toUsd(amount, _decimalsOf(paymentToken));
        address resolved = _resolveReferrer(buyer, referrer);
        (q,) = _quote(usd, resolved != address(0));
        q.referrer = resolved;
    }

    /// @notice Convertit un montant de monnaie native en dollars (18 décimales) au prix de l'oracle.
    function nativeToUsd(uint256 amount) external view returns (uint256) {
        return _nativeToUsd(amount);
    }

    /// @notice Jetons débloqués à ce jour pour `account` (réclamés ou non).
    function vestedOf(address account) public view returns (uint256) {
        return vestedAmountAt(purchasedTokens[account], block.timestamp);
    }

    /// @notice Jetons que `account` peut réclamer maintenant.
    function claimableOf(address account) public view returns (uint256) {
        if (refundsEnabled()) return 0;
        return vestedOf(account) - claimedTokens[account];
    }

    /// @notice Calcule la part débloquée d'un montant `total` à un instant donné, selon le calendrier en vigueur.
    /// @dev Utilisable par le frontend pour tracer le calendrier « jetons débloqués par mois ».
    function vestedAmountAt(uint256 total, uint256 timestamp) public view returns (uint256) {
        uint256 start = claimStartTime;
        if (start == 0 || timestamp < start) return 0;
        uint256 tgeAmount = total * tgeUnlockBps / BPS;
        uint256 linearStart = start + cliffDuration;
        if (timestamp < linearStart) return tgeAmount;
        uint256 elapsed = timestamp - linearStart;
        if (elapsed >= vestingDuration) return total;
        return tgeAmount + Math.mulDiv(total - tgeAmount, elapsed, vestingDuration);
    }

    /// @notice Index et données de l'étape en cours (étape vide si tout est vendu).
    function getCurrentStage() external view returns (uint256 index, Stage memory stage) {
        index = currentStage;
        if (index < stages.length) stage = stages[index];
    }

    /// @notice Données d'une étape.
    function getStage(uint256 index) external view returns (Stage memory) {
        if (index >= stages.length) revert InvalidStageIndex();
        return stages[index];
    }

    /// @notice Toutes les étapes.
    function getAllStages() external view returns (Stage[] memory) {
        return stages;
    }

    /// @notice Nombre d'étapes.
    function stageCount() external view returns (uint256) {
        return stages.length;
    }

    /// @notice Jetons encore disponibles, de l'étape en cours à la dernière.
    function remainingTokens() public view returns (uint256 remaining) {
        uint256 len = stages.length;
        for (uint256 i = currentStage; i < len; ++i) {
            remaining += stages[i].tokensAvailable - stages[i].tokensSold;
        }
    }

    /// @notice Vrai si un achat est possible maintenant (dates, pause, stock).
    function isActive() public view returns (bool) {
        return !paused() && _saleStarted() && block.timestamp < endTime && currentStage < stages.length;
    }

    /// @notice Vrai si la prévente est terminée (date de fin passée ou toutes les étapes vendues).
    function hasEnded() public view returns (bool) {
        return (endTime != 0 && block.timestamp >= endTime) || currentStage >= stages.length;
    }

    /// @notice Vrai si les remboursements sont ouverts (Escrow, fin de prévente, soft cap non atteint).
    function refundsEnabled() public view returns (bool) {
        return fundsMode == FundsMode.Escrow && endTime != 0 && block.timestamp >= endTime
            && totalRaisedUsd < softCap;
    }

    /// @notice Jetons que le contrat doit conserver pour honorer toutes les réclamations futures.
    function tokensReserved() public view returns (uint256) {
        if (refundsEnabled()) return 0;
        return totalTokensSold - totalTokensClaimed;
    }

    /// @notice Jetons manquants sur le contrat pour couvrir tous les achats (0 si le solde suffit).
    function tokenDeficit() external view returns (uint256) {
        uint256 reserved = tokensReserved();
        uint256 balance = saleToken.balanceOf(address(this));
        return reserved > balance ? reserved - balance : 0;
    }

    /// @notice État public complet de la prévente en un seul appel.
    function saleInfo() external view returns (SaleInfo memory info) {
        info.saleToken = address(saleToken);
        info.treasury = treasury;
        info.fundsMode = fundsMode;
        info.startTime = startTime;
        info.endTime = endTime;
        info.claimStartTime = claimStartTime;
        info.currentStage = currentStage;
        info.stageCount = stages.length;
        info.currentPrice = currentStage < stages.length ? stages[currentStage].price : 0;
        info.minPurchaseUsd = minPurchaseUsd;
        info.maxPurchasePerWallet = maxPurchasePerWallet;
        info.softCap = softCap;
        info.hardCap = hardCap;
        info.totalRaisedUsd = totalRaisedUsd;
        info.totalTokensSold = totalTokensSold;
        info.totalTokensClaimed = totalTokensClaimed;
        info.tokenBalance = saleToken.balanceOf(address(this));
        info.remainingTokens = remainingTokens();
        info.tgeUnlockBps = tgeUnlockBps;
        info.cliffDuration = cliffDuration;
        info.vestingDuration = vestingDuration;
        info.referralBonusBps = referralBonusBps;
        info.refereeBonusBps = refereeBonusBps;
        info.priceFeed = address(priceFeed);
        info.paused = paused();
        info.active = isActive();
        info.ended = hasEnded();
        info.refundsEnabled = refundsEnabled();
    }

    /// @notice Situation complète d'un acheteur en un seul appel.
    function getUserInfo(address account) external view returns (UserInfo memory info) {
        info.purchasedTokens = purchasedTokens[account];
        info.claimedTokens = claimedTokens[account];
        info.claimableTokens = claimableOf(account);
        info.vestedTokens = vestedOf(account);
        info.contributedUsd = contributedUsd[account];
        info.referrer = referrerOf[account];
        info.referralCount = referralCount[account];
        info.referralRewards = referralRewards[account];
    }

    // ---------------------------------------------------------------------------------------------
    // Administration (propriétaire = multisig Safe en production)
    // ---------------------------------------------------------------------------------------------

    /// @notice Redéfinit toutes les étapes. Uniquement avant le début de la prévente.
    function setStages(StageConfig[] calldata configs) external onlyOwner {
        if (_saleStarted()) revert SaleAlreadyStarted();
        uint256 len = configs.length;
        if (len == 0 || len > MAX_STAGES) revert InvalidStageCount();

        delete stages;
        for (uint256 i = 0; i < len; ++i) {
            StageConfig calldata c = configs[i];
            _validateStage(c);
            stages.push(Stage({price: c.price, tokensAvailable: c.tokensAvailable, tokensSold: 0, bonusBps: c.bonusBps}));
            emit StageUpdated(i, c.price, c.tokensAvailable, c.bonusBps);
        }
        currentStage = 0;
        emit StagesSet(len);
    }

    /// @notice Modifie une étape. Une fois la prévente commencée, seules les étapes futures sont modifiables.
    function updateStage(uint256 index, StageConfig calldata config) external onlyOwner {
        if (index >= stages.length) revert InvalidStageIndex();
        if (_saleStarted() && index <= currentStage) revert StageLocked(index);
        _validateStage(config);

        Stage storage s = stages[index];
        s.price = config.price;
        s.tokensAvailable = config.tokensAvailable;
        s.bonusBps = config.bonusBps;
        emit StageUpdated(index, config.price, config.tokensAvailable, config.bonusBps);
    }

    /// @notice Clôt l'étape en cours et passe à la suivante (le reliquat de l'étape close reste invendu).
    function advanceStage() external onlyOwner {
        if (hasEnded()) revert SaleEnded();
        uint256 from = currentStage;
        currentStage = from + 1;
        emit StageAdvanced(from, from + 1);
    }

    /// @notice Définit les dates de prévente. Une fois la prévente commencée, seule la date de fin peut changer.
    function setSaleTimes(uint64 start, uint64 end) external onlyOwner {
        if (_saleStarted()) {
            if (block.timestamp >= endTime) revert SaleEnded();
            if (start != startTime) revert SaleAlreadyStarted();
        } else if (start < block.timestamp) {
            revert InvalidTime();
        }
        if (end <= start || end <= block.timestamp) revert InvalidTime();
        if (claimStartTime != 0 && end > claimStartTime) revert InvalidTime();

        startTime = start;
        endTime = end;
        emit SaleTimesUpdated(start, end);
    }

    /// @notice Définit la date d'ouverture des réclamations (TGE). Modifiable tant qu'elle n'est pas atteinte ;
    ///         doit être postérieure ou égale à la fin de la prévente.
    function setClaimStartTime(uint64 claimStart) external onlyOwner {
        if (claimStartTime != 0 && block.timestamp >= claimStartTime) revert ClaimAlreadyStarted();
        if (endTime == 0 || claimStart < endTime || claimStart <= block.timestamp) revert InvalidTime();

        claimStartTime = claimStart;
        emit ClaimStartTimeUpdated(claimStart);
    }

    /// @notice Définit l'achat minimal par transaction et la contribution maximale par wallet (USD, 18 décimales).
    function setPurchaseLimits(uint256 minUsd, uint256 maxPerWalletUsd) external onlyOwner {
        if (minUsd == 0 || maxPerWalletUsd < minUsd) revert InvalidLimits();
        minPurchaseUsd = minUsd;
        maxPurchasePerWallet = maxPerWalletUsd;
        emit PurchaseLimitsUpdated(minUsd, maxPerWalletUsd);
    }

    /// @notice Définit le soft cap et le hard cap (USD, 18 décimales).
    /// @dev Le soft cap est figé dès le début de la prévente (il conditionne les remboursements).
    ///      Le hard cap ne peut pas descendre sous le montant déjà collecté.
    function setCaps(uint256 soft, uint256 hard) external onlyOwner {
        if (_saleStarted() && soft != softCap) revert SoftCapLocked();
        if (hard == 0 || hard < soft || hard < totalRaisedUsd) revert InvalidCaps();
        softCap = soft;
        hardCap = hard;
        emit CapsUpdated(soft, hard);
    }

    /// @notice Définit le calendrier de déblocage. Figé dès le début de la prévente.
    /// @param tgeBps Part débloquée au TGE (points de base).
    /// @param cliff Blocage après le TGE avant le déblocage linéaire.
    /// @param duration Durée du déblocage linéaire du reste.
    function setVesting(uint16 tgeBps, uint64 cliff, uint64 duration) external onlyOwner {
        if (_saleStarted()) revert VestingLocked();
        if (tgeBps > BPS || cliff > MAX_VESTING_PERIOD || duration > MAX_VESTING_PERIOD) revert InvalidVesting();
        tgeUnlockBps = tgeBps;
        cliffDuration = cliff;
        vestingDuration = duration;
        emit VestingUpdated(tgeBps, cliff, duration);
    }

    /// @notice Définit les bonus de parrainage (s'appliquent aux achats futurs).
    /// @param referrerBps Récompense du parrain (points de base des jetons de base du filleul).
    /// @param refereeBps Bonus du filleul (points de base de ses jetons de base).
    function setReferralConfig(uint16 referrerBps, uint16 refereeBps) external onlyOwner {
        if (referrerBps > MAX_REFERRAL_BPS || refereeBps > MAX_REFERRAL_BPS) revert InvalidReferralConfig();
        referralBonusBps = referrerBps;
        refereeBonusBps = refereeBps;
        emit ReferralConfigUpdated(referrerBps, refereeBps);
    }

    /// @notice Accepte ou retire un stablecoin. Ses décimales sont lues sur le contrat du jeton.
    function setAcceptedStablecoin(address token, bool accepted) external onlyOwner {
        if (token == address(0) || token == address(saleToken)) revert InvalidStablecoin();
        uint8 dec = stablecoinDecimals[token];
        if (accepted) {
            dec = IERC20Metadata(token).decimals();
            if (dec > USD_DECIMALS) revert InvalidStablecoin();
            stablecoinDecimals[token] = dec;
        }
        acceptedStablecoins[token] = accepted;
        emit StablecoinUpdated(token, accepted, dec);
    }

    /// @notice Change l'adresse de trésorerie.
    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        emit TreasuryUpdated(treasury, newTreasury);
        treasury = newTreasury;
    }

    /// @notice Configure le flux de prix Chainlink de la monnaie native. Adresse zéro = paiement natif désactivé.
    /// @param feed Flux de prix (ex. BNB/USD).
    /// @param maxAge Ancienneté maximale acceptée d'un prix, en secondes (selon le « heartbeat » du flux).
    function setPriceFeed(address feed, uint32 maxAge) external onlyOwner {
        uint8 dec = 0; // reste 0 quand le paiement natif est désactivé
        if (feed != address(0)) {
            dec = AggregatorV3Interface(feed).decimals();
            if (dec > USD_DECIMALS || maxAge == 0 || maxAge > MAX_PRICE_AGE_LIMIT) revert InvalidPriceFeed();
        }
        priceFeed = AggregatorV3Interface(feed);
        priceFeedDecimals = dec;
        maxPriceAge = maxAge;
        emit PriceFeedUpdated(feed, maxAge);
    }

    /// @notice Met les achats en pause (urgence). Les réclamations et remboursements restent possibles.
    function pause() external onlyOwner {
        _pause();
    }

    /// @notice Reprend les achats.
    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Dépose sur le contrat les jetons à distribuer (le propriétaire doit avoir approuvé `amount`).
    function depositSaleTokens(uint256 amount) external onlyOwner {
        if (amount == 0) revert ZeroAmount();
        uint256 balanceBefore = saleToken.balanceOf(address(this));
        saleToken.safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = saleToken.balanceOf(address(this)) - balanceBefore;
        totalTokensDeposited += received;
        emit SaleTokensDeposited(msg.sender, received);
    }

    /// @notice Retire les jetons non dus aux acheteurs, après la fin de la prévente.
    /// @dev Ne peut jamais toucher aux jetons réservés (`tokensReserved()`).
    function withdrawUnsoldTokens(address to) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (!hasEnded()) revert SaleNotEnded();
        uint256 reserved = tokensReserved();
        uint256 balance = saleToken.balanceOf(address(this));
        if (balance <= reserved) revert NothingToWithdraw();

        uint256 amount = balance - reserved;
        saleToken.safeTransfer(to, amount);
        emit UnsoldTokensWithdrawn(to, amount);
    }

    /// @notice Envoie à la trésorerie les fonds séquestrés d'une devise (mode Escrow, soft cap atteint).
    /// @param paymentToken Devise (adresse zéro = monnaie native).
    function withdrawRaisedFunds(address paymentToken) external onlyOwner nonReentrant {
        if (fundsMode != FundsMode.Escrow) revert NotEscrowMode();
        if (totalRaisedUsd < softCap) revert SoftCapNotReached();
        uint256 amount = escrowedBalance[paymentToken];
        if (amount == 0) revert NothingToWithdraw();

        escrowedBalance[paymentToken] = 0;
        _transferOut(paymentToken, treasury, amount);
        emit RaisedFundsWithdrawn(paymentToken, treasury, amount);
    }

    /// @notice Récupère des jetons envoyés par erreur sur le contrat.
    /// @dev Interdit pour le jeton vendu (voir `withdrawUnsoldTokens`) et pour les fonds séquestrés.
    function recoverERC20(address token, uint256 amount) external onlyOwner nonReentrant {
        if (token == address(saleToken)) revert CannotRecoverSaleToken();
        uint256 available = IERC20(token).balanceOf(address(this)) - escrowedBalance[token];
        if (amount == 0 || amount > available) revert InsufficientRecoverableBalance(available);

        address to = owner();
        IERC20(token).safeTransfer(to, amount);
        emit ERC20Recovered(token, to, amount);
    }

    /// @notice Désactivé : renoncer à la propriété bloquerait définitivement les fonds séquestrés et les jetons invendus.
    function renounceOwnership() public view override onlyOwner {
        revert RenounceOwnershipDisabled();
    }

    // ---------------------------------------------------------------------------------------------
    // Logique interne
    // ---------------------------------------------------------------------------------------------

    /// @dev Vérifications + effets d'un achat (sans interaction externe). Renvoie les jetons crédités à l'acheteur.
    function _purchase(address buyer, address paymentToken, uint256 amountPaid, uint256 usd, address referrerCandidate)
        private
        returns (uint256)
    {
        _requireSaleActive();
        _requireWithinLimits(buyer, usd);

        address referrer = _resolveReferrer(buyer, referrerCandidate);
        (Quote memory q, uint256[] memory alloc) = _quote(usd, referrer != address(0));
        if (q.unfilledUsd != 0) revert InsufficientSaleSupply(q.unfilledUsd);
        if (q.buyerTokens == 0) revert ZeroTokens();

        _commitStages(q, alloc);
        contributedUsd[buyer] += usd;
        totalRaisedUsd += usd;
        purchasedTokens[buyer] += q.buyerTokens;
        totalTokensSold += q.buyerTokens + q.referrerReward;
        if (referrer != address(0)) _recordReferral(buyer, referrer, q.referrerReward);
        if (fundsMode == FundsMode.Escrow) {
            paidAmount[buyer][paymentToken] += amountPaid;
            escrowedBalance[paymentToken] += amountPaid;
        }

        emit TokensPurchased(buyer, paymentToken, amountPaid, usd, q.buyerTokens, q.startStage, referrer);
        return q.buyerTokens;
    }

    /// @dev Calcule un achat de `usd` dollars à partir de l'étape en cours, en débordant sur les étapes
    ///      suivantes si nécessaire. `alloc[i]` = jetons prélevés sur le stock de l'étape i.
    function _quote(uint256 usd, bool withReferral) private view returns (Quote memory q, uint256[] memory alloc) {
        uint256 len = stages.length;
        alloc = new uint256[](len);
        uint256 refereeBps = withReferral ? refereeBonusBps : 0;
        uint256 referrerBps = withReferral ? referralBonusBps : 0;
        uint256 remaining = usd;
        uint256 i = currentStage;

        q.usdAmount = usd;
        q.startStage = i;
        while (remaining != 0 && i < len) {
            Chunk memory c = _fillStage(stages[i], remaining, refereeBps, referrerBps);
            alloc[i] = c.total;
            q.baseTokens += c.base;
            q.stageBonusTokens += c.stageBonus;
            q.referralBonusTokens += c.refereeBonus;
            q.referrerReward += c.referrerReward;
            remaining -= c.cost;
            if (!c.exhausted) break;
            ++i;
        }
        q.buyerTokens = q.baseTokens + q.stageBonusTokens + q.referralBonusTokens;
        q.unfilledUsd = remaining;
        q.endStage = i;
    }

    /// @dev Remplit une étape avec au plus `remaining` dollars. Si le stock de l'étape ne suffit pas, achète
    ///      tout le stock (coût arrondi au supérieur) et signale l'étape comme épuisée.
    function _fillStage(Stage storage s, uint256 remaining, uint256 refereeBps, uint256 referrerBps)
        private
        view
        returns (Chunk memory c)
    {
        uint256 left = s.tokensAvailable - s.tokensSold;
        c = _split(Math.mulDiv(remaining, tokenUnit, s.price), s.bonusBps, refereeBps, referrerBps);
        c.cost = remaining;
        if (c.total > left) {
            uint256 multiplier = BPS + s.bonusBps + refereeBps + referrerBps;
            c = _split(Math.mulDiv(left, BPS, multiplier), s.bonusBps, refereeBps, referrerBps);
            // Toujours <= remaining (démontré dans les commentaires d'audit) ; `min` par sécurité.
            c.cost = Math.min(Math.mulDiv(c.base, s.price, tokenUnit, Math.Rounding.Ceil), remaining);
        }
        c.exhausted = c.total >= left;
    }

    /// @dev Répartit des jetons de base en bonus d'étape, bonus filleul et récompense parrain.
    function _split(uint256 base, uint256 stageBps, uint256 refereeBps, uint256 referrerBps)
        private
        pure
        returns (Chunk memory c)
    {
        c.base = base;
        c.stageBonus = base * stageBps / BPS;
        c.refereeBonus = base * refereeBps / BPS;
        c.referrerReward = base * referrerBps / BPS;
        c.total = base + c.stageBonus + c.refereeBonus + c.referrerReward;
    }

    /// @dev Inscrit les jetons prélevés dans chaque étape et avance l'étape courante si besoin.
    function _commitStages(Quote memory q, uint256[] memory alloc) private {
        uint256 last = Math.min(q.endStage, alloc.length - 1);
        for (uint256 i = q.startStage; i <= last; ++i) {
            if (alloc[i] != 0) stages[i].tokensSold += alloc[i];
        }
        if (q.endStage != q.startStage) {
            currentStage = q.endStage;
            emit StageAdvanced(q.startStage, q.endStage);
        }
    }

    /// @dev Enregistre le lien de parrainage (au premier achat) et crédite la récompense du parrain.
    function _recordReferral(address buyer, address referrer, uint256 reward) private {
        if (referrerOf[buyer] == address(0)) {
            referrerOf[buyer] = referrer;
            ++referralCount[referrer];
            emit ReferrerSet(buyer, referrer);
        }
        if (reward != 0) {
            purchasedTokens[referrer] += reward;
            referralRewards[referrer] += reward;
            emit ReferralRewarded(referrer, buyer, reward);
        }
    }

    /// @dev Parrain retenu : celui déjà enregistré ; sinon, au premier achat uniquement, le candidat s'il est
    ///      différent de l'acheteur et a lui-même déjà acheté (limite la création de faux parrains).
    function _resolveReferrer(address buyer, address candidate) private view returns (address) {
        address stored = referrerOf[buyer];
        if (stored != address(0)) return stored;
        if (
            candidate == address(0) || candidate == buyer || contributedUsd[buyer] != 0
                || contributedUsd[candidate] == 0
        ) return address(0);
        return candidate;
    }

    function _requireSaleActive() private view {
        if (!_saleStarted()) revert SaleNotStarted();
        if (block.timestamp >= endTime) revert SaleEnded();
        if (currentStage >= stages.length) revert SaleSoldOut();
    }

    function _requireWithinLimits(address buyer, uint256 usd) private view {
        if (usd < minPurchaseUsd) revert BelowMinimumPurchase(usd, minPurchaseUsd);
        uint256 walletTotal = contributedUsd[buyer] + usd;
        if (walletTotal > maxPurchasePerWallet) revert ExceedsWalletLimit(walletTotal, maxPurchasePerWallet);
        uint256 raised = totalRaisedUsd + usd;
        if (raised > hardCap) revert ExceedsHardCap(raised, hardCap);
    }

    function _saleStarted() private view returns (bool) {
        return startTime != 0 && block.timestamp >= startTime;
    }

    function _validateStage(StageConfig calldata c) private pure {
        if (c.price == 0 || c.tokensAvailable == 0 || c.bonusBps > MAX_STAGE_BONUS_BPS) revert InvalidStageConfig();
    }

    function _decimalsOf(address stablecoin) private view returns (uint8) {
        if (!acceptedStablecoins[stablecoin]) revert StablecoinNotAccepted(stablecoin);
        return stablecoinDecimals[stablecoin];
    }

    function _toUsd(uint256 amount, uint8 decimals) private pure returns (uint256) {
        return amount * 10 ** (USD_DECIMALS - decimals);
    }

    /// @dev Prix de l'oracle avec contrôles : prix strictement positif, horodatage non futur et suffisamment récent.
    function _nativeToUsd(uint256 amount) private view returns (uint256) {
        AggregatorV3Interface feed = priceFeed;
        if (address(feed) == address(0)) revert NativePaymentDisabled();
        (, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        if (answer <= 0) revert InvalidOraclePrice();
        if (updatedAt == 0 || updatedAt > block.timestamp || block.timestamp - updatedAt > maxPriceAge) {
            revert StaleOraclePrice(updatedAt);
        }
        uint256 price18 = uint256(answer) * 10 ** (USD_DECIMALS - priceFeedDecimals);
        return Math.mulDiv(amount, price18, 1e18);
    }

    function _transferOut(address paymentToken, address to, uint256 amount) private {
        if (paymentToken == NATIVE) _sendNative(to, amount);
        else IERC20(paymentToken).safeTransfer(to, amount);
    }

    function _sendNative(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert NativeTransferFailed();
    }
}
