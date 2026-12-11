import type { Brand } from "./brand";

export type Role = "customer" | "admin" | "delivery";
export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
/** Kidswear chest sizes in inches (22 ≈ 2–3 yrs … 40 ≈ 16 yrs), as printed on Indian kidswear catalogs ("22x32"). */
export const KID_SIZES = ["22", "24", "26", "28", "30", "32", "34", "36", "38", "40"] as const;
export type Size = (typeof SIZES)[number] | (typeof KID_SIZES)[number] | "Free";
export const ALL_SIZES: Size[] = [...SIZES, ...KID_SIZES, "Free"];
/** Legacy demo categories; live categories are admin-managed in DB.categories. */
export const CATEGORIES = ["men", "women", "kids", "accessories", "seasonal"] as const;
export type Category = string;
/** A shop category (Admin → Categories). `slug` is what products store in `category` and what /shop?category= uses. */
export interface CategoryDef { slug: string; label: string; tagline: string; image?: string; active: boolean }
export const ART_KINDS = ["tee", "shirt", "hoodie", "jacket", "dress", "pants", "skirt", "shorts", "cap", "bag", "scarf", "sneaker"] as const;
export type ArtKind = (typeof ART_KINDS)[number];

/** Image strings are either a URL or "art:<kind>:<hex>:<view>" for built-in generated product art. */
export interface ColorOption { name: string; hex: string; images: string[] }
export interface Variant { sku: string; color: string; size: Size; stock: number; price?: number }

export interface Product {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: Category;
  subcategory: string;
  kind: ArtKind;
  fabric: string;
  description: string;
  details: string[];
  mrp: number;
  price: number;
  colors: ColorOption[];
  sizes: Size[];
  variants: Variant[];
  rating: number;
  ratingCount: number;
  sold: number;
  views: number;
  createdAt: number;
  flashSale: { percent: number; endsAt: number } | null;
  video?: string;
  active: boolean;
}

export interface Address {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  label: "Home" | "Work" | "Other";
  isDefault?: boolean;
}

export interface Measurements { height?: number; chest?: number; waist?: number; hips?: number; inseam?: number; fit?: "slim" | "regular" | "relaxed" }

export interface User {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  passwordHash?: string;
  googleId?: string;
  tokenVersion?: number;
  role: Role;
  blocked: boolean;
  addresses: Address[];
  measurements: Measurements;
  createdAt: number;
  lastActiveAt: number;
  coins?: number;
  referralCode?: string;
  referredBy?: string;
  referralRewarded?: boolean;
  /** Server copy of the bag for logged-in users (abandoned-cart reminders + cross-device restore). */
  cart?: { items: CartLine[]; updatedAt: number; remindedAt?: number };
  membership?: { planId: string; since: number; expiresAt: number };
  /** YYYY-MM-DD; drives the yearly birthday reward. */
  dob?: string;
  birthdayRewardYear?: number;
  /** YYYY-MM-DD; wedding / relationship anniversary. */
  anniversary?: string;
  /** Any other personal milestone (e.g. Partner's birthday, Kid's birthday). */
  specialEvent?: { label: string; date: string };
  /** Social platforms whose follow reward was claimed. */
  socialClaimed?: string[];
  /** Instagram username the customer gave when claiming the follow reward (lowercase, no @). */
  igHandle?: string;
  /** Follow status straight from Instagram (only known once the customer has sent us a DM). */
  igOfficial?: { follows: boolean; at: number };
  /** Admin checked in the Instagram / Facebook app whether this customer really follows (link id → result). */
  followChecks?: Record<string, { ok: boolean; at: number; by: string }>;
  /** Delivery partners: the city they serve. */
  city?: string;
  /** CRM profile used by the WhatsApp / social integration. */
  crm?: CrmProfile;
}

export type OrderStatus =
  | "placed" | "packed" | "shipped" | "out_for_delivery" | "delivered"
  | "cancelled" | "return_requested" | "returned" | "exchange_requested" | "exchanged" | "return_rejected";

export const FLOW: OrderStatus[] = ["placed", "packed", "shipped", "out_for_delivery", "delivered"];

export type PaymentMethod = "card" | "upi" | "netbanking" | "wallet" | "cod";

export interface OrderItem { productId: string; slug: string; name: string; brand: string; image: string; color: string; size: Size; sku: string; qty: number; price: number; mrp: number }

export interface Totals { mrp: number; discount: number; coupon: number; member?: number; coins?: number; delivery: number; tax: number; total: number }

export interface TrackingCheckpoint {
  id: string;
  title: string;
  location?: string;
  note?: string;
  by?: string;
  at: number;
}

export interface Order {
  id: string;
  ref: string;
  userId: string;
  items: OrderItem[];
  address: Address;
  deliverySpeed: "standard" | "express";
  payment: { method: PaymentMethod; status: "paid" | "pending" | "refunded"; txnId?: string };
  couponCode?: string;
  totals: Totals;
  status: OrderStatus;
  timeline: { status: OrderStatus; at: number; note?: string }[];
  deliveryPartnerId?: string;
  trackingCode?: string;
  courierName?: string;
  trackingUrl?: string;
  trackingLogs?: TrackingCheckpoint[];
  returnRequest?: { type: "return" | "exchange"; reason: string; at: number; exchangeSize?: Size };
  createdAt: number;
  eta: number;
  coinsUsed?: number;
  coinsEarned?: number;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  name: string;
  rating: number;
  title: string;
  body: string;
  photos: string[];
  verified: boolean;
  size?: string;
  createdAt: number;
}

export interface Coupon {
  code: string;
  description: string;
  type: "percent" | "flat";
  value: number;
  minOrder: number;
  maxDiscount?: number;
  expiresAt?: number;
  active: boolean;
  used: number;
  /** Restrict to these customers (personal / segment offers). */
  userIds?: string[];
  onePerUser?: boolean;
}

export interface Banner { id: string; eyebrow: string; title: string; subtitle: string; cta: string; href: string; from: string; to: string; art: { kind: ArtKind; hex: string }; badge?: string; /** Uploaded banner photo; replaces the generated art. */ image?: string; /** Render uploaded image full-bleed without text/gradient overlay. */ fullImage?: boolean; active?: boolean }

export interface Notification { id: string; userId: string | null; title: string; body: string; href?: string; createdAt: number; readBy: string[] }
export interface Campaign { id: string; title: string; body: string; href?: string; audience: string; sentAt: number; reach: number }

export interface Ticket {
  id: string;
  userId: string;
  subject: string;
  orderRef?: string;
  status: "open" | "resolved";
  messages: { from: "customer" | "admin"; body: string; at: number }[];
  createdAt: number;
}

export interface Otp { phone: string; hash: string; expiresAt: number; attempts: number; sentAt: number }

export interface DB {
  version: number;
  users: User[];
  products: Product[];
  orders: Order[];
  reviews: Review[];
  coupons: Coupon[];
  banners: Banner[];
  notifications: Notification[];
  campaigns: Campaign[];
  tickets: Ticket[];
  otps: Otp[];
  secret: string;
  retention: RetentionSettings;
  coinLedger: CoinEntry[];
  waitlist: WaitlistEntry[];
  delivery?: DeliverySettings;
  memberships?: MembershipPurchase[];
  brand?: Brand;
  categories?: CategoryDef[];
  analytics?: AnalyticsEvent[];
  integrations?: IntegrationSettings;
  integrationMessages?: IntegrationMessage[];
  /** Every outbound social action (or blocked / dry-run attempt): who, what, when. */
  socialAudit?: SocialAudit[];
  socialLeads?: SocialLead[];
  /** WhatsApp consent records: who agreed to receive messages, how, when and with what wording. */
  waConsents?: WaConsent[];
  igDaily?: IgDaily[];
  igMedia?: IgMedia[];
  /** HMAC of the last ADMIN_RESET_PASSWORD applied, so each value resets the password only once. */
  adminResetMark?: string;
}

/* ---------------- WhatsApp / social CRM ---------------- */
export type IntegrationChannel = "whatsapp" | "instagram" | "facebook" | "messenger" | "telegram" | "youtube" | "system";
export type AutomationKey =
  | "welcome"
  | "order_placed"
  | "order_shipped"
  | "order_delivered"
  | "abandoned_cart"
  | "back_in_stock"
  | "return_update";

export interface WhatsAppAutoReplyRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Case-insensitive words/phrases; any match triggers the reply. */
  keywords: string[];
  reply: string;
  /** At most one automatic reply per customer per day. */
  oncePerDay?: boolean;
}

export interface Automation {
  id: string;
  key: AutomationKey;
  name: string;
  channel: "whatsapp";
  enabled: boolean;
  /** Delay before delivery; 0 sends on the next background run. */
  delayMinutes: number;
  /** Supports {{name}}, {{first}}, {{brand}}, {{orderRef}}, {{orderTotal}}, {{status}}, {{product}}, {{size}}, {{color}}, {{link}}. */
  template: string;
  /** Approved Meta template used outside the 24-hour window; params fill {{1}}, {{2}}… in order. */
  templateName?: string;
  templateLang?: string;
  /** Comma-separated placeholders, e.g. "{{first}}, {{orderRef}}". */
  templateParams?: string;
  lastRunAt?: number;
  sent?: number;
}

export interface IntegrationMessage {
  id: string;
  channel: IntegrationChannel;
  direction: "out" | "in";
  /** WhatsApp phone digits or social handle. */
  to?: string;
  from?: string;
  /** WhatsApp profile name or social username of an inbound sender. */
  contactName?: string;
  userId?: string;
  automation?: string;
  body: string;
  /** "review" = an AI-drafted reply waiting for a person to approve it. */
  status: "queued" | "sending" | "sent" | "failed" | "received" | "skipped" | "review";
  /** Comment class set by the comment agent (question, complaint, spam…). */
  label?: string;
  /** Instagram DMs: does the sender follow us, per Meta's User Profile API (checked at most once a day). */
  igFollows?: boolean;
  error?: string;
  providerId?: string;
  accountId?: string;
  threadId?: string;
  createdAt: number;
  sentAt?: number;
  /** WhatsApp delivery receipts. */
  deliveredAt?: number;
  readAt?: number;
  claimedAt?: number;
  /** Random token of the delivery run that currently owns a "sending" claim. */
  claimToken?: string;
  /** Delivery attempts so far; the message is failed after 3. */
  attempts?: number;
  /** Not delivered before this time (automation delayMinutes). */
  sendAfter?: number;
  /** Send as an approved WhatsApp template instead of free text. */
  template?: WhatsAppTemplateRef;
}

export interface WhatsAppTemplateRef {
  name: string;
  lang: string;
  params: string[];
}

/** Keyword rule for Instagram / Facebook comments and DMs (runs on the Meta webhook). */
export interface SocialRule {
  id: string;
  name: string;
  platform: "all" | "instagram" | "facebook";
  appliesTo: "comments" | "dms" | "both";
  matchType: "contains" | "exact" | "all";
  keywords: string[];
  replyTemplates: string[];
  autoLike: boolean;
  autoDm: boolean;
  autoDmTemplate?: string;
  enabled: boolean;
  triggerCount?: number;
  createdAt: number;
}

export interface SocialPost {
  id: string;
  platform: "instagram" | "facebook";
  caption: string;
  mediaUrl?: string;
  /** "pending" = waiting for approval before it may be scheduled or published. */
  status: "draft" | "pending" | "scheduled" | "publishing" | "published" | "failed";
  /** Instagram only; a single image when empty. */
  mediaType?: "IMAGE" | "CAROUSEL" | "REELS" | "STORIES";
  /** Extra carousel images (mediaUrl is the first). */
  mediaUrls?: string[];
  altText?: string;
  /** Instagram container made for this post. Kept so a retry resumes it instead of posting twice. */
  containerId?: string;
  claimedAt?: number;
  approvedBy?: string;
  scheduledAt?: number;
  publishedAt?: number;
  providerId?: string;
  error?: string;
  createdAt: number;
}

/** Safety rails and AI behaviour of the Instagram / Facebook agent. */
export interface SocialAgentSettings {
  /** Kill switch: no automatic reply, DM, hide or publish while true (env AGENT_PAUSED=true does the same). */
  paused: boolean;
  /** Log what would be sent instead of sending it. */
  dryRun: boolean;
  /** Claude answers DMs from the knowledge base. */
  aiReplies: boolean;
  /** Posts wait for an approval before they are scheduled or published. */
  requireApproval: boolean;
  /** Hide spam / abuse and hold complaints for a person. */
  commentSafety: boolean;
  /** Automatic DMs / comment replies allowed per 24 hours. */
  dmCap: number;
  replyCap: number;
  /** Approved facts (prices, policies, FAQs). The AI may answer only from this. */
  knowledgeBase: string;
  brandVoice: string;
  language: "gujlish" | "gujarati" | "hindi" | "english";
  /** Festivals / sale days, one per line: "MM-DD Name" (every year) or "YYYY-MM-DD Name". */
  events: string;
  insightsAt?: number;
  storiesAt?: number;
}

export interface YtAudit {
  at: number;
  result: import("./yt-core").ChannelAudit;
  branding: import("./yt-core").BrandingChannel;
  /** AI advice; every number in it was checked against the audit data. */
  ai?: { at: number; summary: string; todo: string[]; description: string; keywords: string[] };
}

export interface YtRival { id: string; handle: string; title: string; subscribers?: number; videos?: number; views?: number; medianViews: number | null; perMonth: number | null; lastUploadDays: number | null; at: number }
export interface YtPlanItem {
  id: string;
  date: string;
  type: "long" | "short" | "community";
  title: string;
  idea: string;
  goal: string;
  /** Why this topic: a search term, a viewer question, a festival, a top video… */
  source?: string;
  status: "idea" | "planned" | "done";
  /** Script, chapters, SEO and thumbnail made in the Create tab. */
  pack?: YtPack;
}

export type { YtAnalytics, YtComment } from "./yt-core.ts";
import type { YtAnalytics, YtComment } from "./yt-core.ts";

export interface YtPack {
  script?: string;
  /** Pasted transcript (SRT, VTT or timestamped lines) used to make chapters. */
  transcript?: string;
  chapters?: string[];
  /** AI draft; the owner picks from it. */
  seo?: { titles: string[]; description: string; tags: string[]; hashtags: string[]; thumbs: { text: string; scene: string }[]; keyword: string; at: number };
  /** What the owner approved for upload. */
  final?: { title: string; description: string; tags: string[]; category: string; language: string };
  thumbUrl?: string;
  /** Set once YouTube has the video: the duplicate guard. */
  video?: { id: string; at: number; by: string; privacy: string; publishAt?: number; playlistId?: string };
  /** Steps after upload that are done (each runs once). */
  after?: { thumb?: boolean; playlist?: boolean; captions?: boolean };
}

/** The store's own YouTube channel, connected through Google OAuth. */
export interface YtSettings {
  /** practice = writes are only noted; live = writes happen; paused = no writes at all. New channels start in practice. */
  mode: "practice" | "live" | "paused";
  /** Google refresh token, AES-GCM encrypted (lib/yt-core sealToken). Never sent to the browser. */
  refreshToken?: string;
  scopes?: string[];
  channel?: { id: string; title: string; handle?: string; thumb?: string; subscribers?: number; hiddenSubscribers?: boolean; videos?: number; views?: number; fetchedAt: number };
  connectedAt?: number;
  connectedBy?: string;
  quota?: { day: string; units: number; uploads: number; searches: number };
  /** Made for Kids default for uploads (COPPA). Unset = ask on every upload; never guessed. */
  madeForKids?: boolean;
  /** Publish without approval. Off unless the owner turns it on. */
  autoPublish: boolean;
  /** Latest channel audit. Holds YouTube data, so it is deleted after 30 days (Developer Policies). */
  lastAudit?: YtAudit;
  /** Search terms and viewer questions (YouTube data: deleted after 30 days). */
  research?: { at: number; searchTerms: { term: string; views: number }[]; questions: { text: string; videoId: string; at: number }[]; commentsAllowed: boolean };
  /** Other channels to compare with, public numbers only (deleted after 30 days unless refreshed). */
  rivals?: YtRival[];
  /** Content calendar: our own plan, kept until deleted. */
  plan?: YtPlanItem[];
  /** Comments on our own videos (YouTube data: dropped when not refreshed for 30 days). */
  comments?: { at: number; list: YtComment[] };
  /** Last analytics pull (YouTube data: dropped after 30 days). */
  analytics?: YtAnalytics;
  /** When the weekly Telegram report last went out. */
  reportAt?: number;
  /** Upload in progress. The session URL lets anyone with it send bytes, so it stays on the server. */
  upload?: { itemId: string; uri: string; size: number; type: string; at: number; by: string; privacy: string; publishAt?: number; playlistId?: string };
  /** Last connection problem, shown on the YouTube tab (e.g. access was revoked in Google). */
  error?: string;
}

export interface SocialAudit {
  id: string;
  at: number;
  /** Admin name, or "agent" for automation. */
  actor: string;
  action: string;
  platform: "instagram" | "facebook" | "whatsapp" | "youtube" | "all";
  target?: string;
  detail?: string;
  mode: "live" | "dry-run" | "blocked";
  reason?: string;
}

/** Consent to receive WhatsApp messages, kept as proof (Meta opt-in policy, India DPDP Act). */
export interface WaConsent {
  /** Phone digits with country code. */
  id: string;
  name?: string;
  userId?: string;
  /** Agreed to offers (marketing), not only order updates. */
  marketing: boolean;
  /** website form, whatsapp chat, qr, in-store, checkout… */
  source: string;
  /** The exact consent text the person saw. */
  wording: string;
  at: number;
  /** "customer" or the admin who recorded an in-store consent. */
  by: string;
  optedOutAt?: number;
  /** Click-to-WhatsApp ad or link that brought them. */
  referral?: string;
}

export interface WaSettings {
  /** Send a welcome with "get offers?" buttons to a new contact. */
  welcome: boolean;
  welcomeText: string;
  /** Offers per customer: at most this many per 2 days and per month. */
  per2Days: number;
  perMonth: number;
  /** No offers between these hours (IST). */
  quietFrom: number;
  quietTo: number;
  /** Working hours (IST); outside them customers get afterHoursText once. */
  hoursFrom: number;
  hoursTo: number;
  afterHoursText: string;
  /** Rupees per delivered template, copied from Meta's rate card (owner updates it). */
  priceMarketing: number;
  priceUtility: number;
  /** From Meta: GREEN, YELLOW, RED, NA, UNKNOWN. */
  quality?: string;
  limit?: string;
  qualityAt?: number;
  /** Templates Meta paused, disabled or rejected (name → reason). */
  templateAlerts: Record<string, string>;
  /** Last campaign test send to the owner's own number. */
  lastTest?: { template: string; at: number };
  /** WhatsApp Status plan: posted by hand (no official API exists). */
  statusPlan: { date: string; text: string; done?: boolean }[];
}

export interface SocialLead {
  /** platform:senderId */
  id: string;
  platform: "instagram" | "facebook" | "whatsapp";
  threadId: string;
  name?: string;
  phone?: string;
  requirement?: string;
  status: "new" | "contacted" | "converted" | "lost";
  hot?: boolean;
  /** A person took over this chat: the agent stays silent. */
  handoff?: boolean;
  /** The customer asked us to stop automatic messages. */
  optedOut?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** One row per day: follower count and the account's last-24-hour totals at the latest sync. */
export interface IgDaily {
  date: string;
  followers: number;
  mediaCount: number;
  metrics: Record<string, number>;
}

export interface IgMedia {
  id: string;
  /** FEED | REELS | STORY (Meta's media_product_type). */
  product: string;
  mediaType?: string;
  caption?: string;
  permalink?: string;
  timestamp: number;
  /** Only the metrics Meta returned; a missing key means "no data", not zero. */
  metrics: Record<string, number>;
  fetchedAt: number;
}

export interface CrmProfile {
  /** Defaults to opted in; an explicit false blocks every automatic WhatsApp message. */
  whatsappOptIn?: boolean;
  leadTemp?: "hot" | "warm" | "cold";
  tags?: string[];
  notes?: { id: string; body: string; at: number; by: string }[];
  source?: string;
  lastContactedAt?: number;
  lastInboundAt?: number;
}

export interface IntegrationSettings {
  whatsapp: {
    enabled: boolean;
    /** Meta WhatsApp Cloud API: the admin's own number. */
    phoneNumberId: string;
    businessAccountId: string;
    accessToken: string;
    /** Filled by "Save & test". */
    displayPhone?: string;
    verifiedName?: string;
    checkedAt?: number;
    autoReply: boolean;
    defaultCountryCode: string;
    rules: WhatsAppAutoReplyRule[];
    agent: WaSettings;
  };
  social: {
    enabled: boolean;
    autoReply: boolean;
    defaultReply: string;
    /** The admin's own Facebook Page (Instagram is the business account linked to it). */
    pageId: string;
    pageToken: string;
    /** Filled by "Save & test". */
    pageName?: string;
    igUserId?: string;
    igUsername?: string;
    checkedAt?: number;
    rules: SocialRule[];
    posts: SocialPost[];
    agent: SocialAgentSettings;
  };
  meta: {
    enabled: boolean;
    /** Meta app secret: verifies X-Hub-Signature-256 on the webhook. */
    appSecret: string;
    /** Random token the admin pastes into the Meta app's webhook settings. */
    verifyToken: string;
    pixelId: string;
    capiToken: string;
    adsToken: string;
    adAccountId: string;
    pageId: string;
    testEventCode: string;
  };
  youtube: YtSettings;
  automations: Automation[];
  lastSyncAt?: number;
  lastWebhookAt?: number;
  updatedAt?: number;
}

/** Sanitised settings sent to the admin UI (secrets never leave the server). */
export interface IntegrationView {
  whatsapp: Omit<IntegrationSettings["whatsapp"], "accessToken"> & {
    tokenMasked: string;
    configured: boolean;
  };
  social: Omit<IntegrationSettings["social"], "pageToken" | "posts"> & {
    pageTokenMasked: string;
    configured: boolean;
  };
  meta: Omit<IntegrationSettings["meta"], "capiToken" | "adsToken" | "appSecret"> & {
    appSecretSet: boolean;
    capiConfigured: boolean;
    adsConfigured: boolean;
  };
  automations: Automation[];
  webhookUrl: string;
  lastSyncAt?: number;
  lastWebhookAt?: number;
  updatedAt?: number;
}

export type AnalyticsKind =
  | "login"
  | "login_failed"
  | "register"
  | "logout"
  | "otp_login"
  | "page_view"
  | "product_view"
  | "search"
  | "add_to_cart"
  | "remove_from_cart"
  | "wishlist_add"
  | "wishlist_remove"
  | "checkout_start"
  | "coupon_apply"
  | "order_place"
  | "order_cancel"
  | "return_request"
  | "review_add"
  | "profile_update"
  | "address_save"
  | "password_change"
  | "account_delete"
  | "waitlist_join"
  | "membership_buy"
  | "social_claim"
  | "support_ticket";
export interface AnalyticsEvent {
  id: string;
  kind: AnalyticsKind;
  userId?: string;
  userName?: string;
  productId?: string;
  productName?: string;
  slug?: string;
  meta?: string;
  at: number;
}

export interface MembershipPlan { id: string; name: string; price: number; days: number; discountPct: number; freeDelivery: boolean; coinMultiplier: number; color: string; active: boolean; tagline: string }
export interface MembershipPurchase { id: string; userId: string; planId: string; planName: string; price: number; method: PaymentMethod; txnId?: string; at: number; expiresAt: number }
export interface SocialLink { id: string; label: string; url: string }
export interface CityRule { id: string; name: string; active: boolean; standardFee: number; expressFee: number; standardDays: [number, number]; expressDays: [number, number]; express: boolean; cod: boolean }
/** City-based delivery. Cities not listed use the defaults, unless restrictToCities is on (then they're not serviceable). */
export interface DeliverySettings { restrictToCities: boolean; freeAbove: number; standardFee: number; expressFee: number; cities: CityRule[] }

export interface Tier { name: string; minSpend: number; multiplier: number; color: string }
export interface RetentionSettings {
  loyalty: { enabled: boolean; earnPer100: number; maxRedeemPct: number; welcomeCoins: number };
  tiers: Tier[];
  /** rewardType "coupon": the referrer gets a personal flat ₹referrerCoins coupon instead of coins. */
  referral: { enabled: boolean; referrerCoins: number; refereeCoins: number; rewardType?: "coins" | "coupon" };
  membership?: { enabled: boolean; plans: MembershipPlan[] };
  birthday?: { enabled: boolean; type: "percent" | "flat"; value: number; validDays: number };
  social?: { enabled: boolean; coins: number; links: SocialLink[] };
  backInStock: { enabled: boolean };
  abandonedCart: { enabled: boolean; afterHours: number };
  segments: { atRiskDays: number; churnDays: number; vipOrders: number };
}
export interface CoinEntry { id: string; userId: string; amount: number; reason: string; orderId?: string; at: number }
export interface WaitlistEntry { id: string; userId: string; productId: string; color: string; size: Size; createdAt: number; notifiedAt?: number }

/** Shape of a cart line kept in the browser; prices here are display-only, the server re-prices at checkout. */
export interface CartLine { productId: string; slug: string; name: string; brand: string; image: string; color: string; size: Size; sku: string; qty: number; price: number; mrp: number }
