/*
 * Step-by-step Meta setup shown on CRM → Settings (website and app read the same list from crmData).
 * Keep the wording plain: the reader is a shop owner, not a developer.
 */

export interface GuideLink { label: string; url: string }
export interface GuideProblem { problem: string; fix: string }
export interface GuideStep {
  id: string;
  title: string;
  /** One line: why this step matters. */
  why: string;
  steps: string[];
  links: GuideLink[];
  /** Values to copy from the CRM into Meta. */
  copy?: { label: string; value: string }[];
  problems: GuideProblem[];
  /** true / false when the CRM can tell, undefined when only Meta knows. */
  done?: boolean;
  /** Not needed for WhatsApp; only for Instagram / Facebook from the public. */
  optional?: string;
}

export interface GuideStatus {
  whatsapp: boolean;
  social: boolean;
  instagram: boolean;
  appSecret: boolean;
  webhookSeen: boolean;
  templates: number;
  webhookUrl: string;
  verifyToken: string;
}

/** Every permission the one system-user token needs for WhatsApp, Facebook and Instagram. */
export const TOKEN_PERMISSIONS = [
  "whatsapp_business_messaging",
  "whatsapp_business_management",
  "business_management",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_messaging",
  "pages_manage_engagement",
  "pages_manage_posts",
  "pages_read_user_content",
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_manage_comments",
  "instagram_content_publish",
];

export function metaSetupGuide(s: GuideStatus): GuideStep[] {
  return [
    {
      id: "ready",
      title: "Get these ready first",
      why: "Meta connects WhatsApp, Facebook and Instagram through one business. Missing pieces cause most failures later.",
      steps: [
        "A Facebook account that can log in to Meta Business Suite.",
        "A Meta Business portfolio (business.facebook.com). You must be an Admin of it.",
        "A Facebook Page for the shop, owned by that business portfolio.",
        "Instagram switched to a Professional (Business) account and linked to that Facebook Page.",
        "A phone number for WhatsApp Business API. It must NOT be active in the WhatsApp or WhatsApp Business app right now.",
        "Your website open on HTTPS (this store), with a privacy policy page.",
      ],
      links: [
        { label: "Create a business portfolio", url: "https://business.facebook.com/overview" },
        { label: "Switch Instagram to Professional", url: "https://help.instagram.com/502981923235522" },
        { label: "Link Instagram to your Page", url: "https://www.facebook.com/business/help/898752960195806" },
      ],
      problems: [
        { problem: "The number is already used on the WhatsApp app", fix: "In the WhatsApp app: Settings → Account → Delete my account. Wait 5 minutes, then add it in Meta. (Back up chats first.)" },
        { problem: "Instagram doesn't appear under the Page", fix: "Instagram app → Profile → ☰ → Account type and tools → Switch to professional account → Business. Then Facebook Page → Settings → Linked accounts → Instagram → Connect." },
        { problem: "Page is not in the business portfolio", fix: "Business settings → Accounts → Pages → Add → Add a Page → choose your Page." },
      ],
    },
    {
      id: "verify",
      title: "Verify your business (optional – skip for your own use)",
      why: "Not needed to connect your own WhatsApp, Facebook Page and Instagram. It only raises WhatsApp's limit above 250 customers a day for messages you start.",
      optional: "Optional. Everything in this CRM works without it.",
      steps: [
        "Open Business settings → Security Center → Start verification.",
        "Enter the legal business name, address and phone exactly as on your GST / Udyam / shop licence.",
        "Upload the document and confirm by phone, email or domain. Approval usually takes 1–3 working days.",
      ],
      links: [{ label: "Security Center", url: "https://business.facebook.com/settings/security" }],
      problems: [
        { problem: "Verification rejected", fix: "Name and address must match the document letter-for-letter, and your website should show the same business name." },
        { problem: "'Start verification' button is missing", fix: "Only portfolio Admins see it, and Meta shows it once an app or WhatsApp account is connected. Do step 3 first, then come back." },
        { problem: "WhatsApp says you reached the messaging limit", fix: "Without verification you can start chats with 250 different customers per 24 hours (replies to customers are unlimited). Verify to raise it." },
      ],
    },
    {
      id: "app",
      title: "Create your Meta app",
      why: "The app is what gives your store permission to use the APIs.",
      steps: [
        "Open Meta for Developers → My Apps → Create app.",
        "Use case: choose 'Other' → Next → app type 'Business' → Next.",
        "App name (e.g. 'Urvi Fashion CRM'), your email, and select your business portfolio → Create app.",
        "In the app dashboard, add the products: WhatsApp, Messenger and Instagram (click 'Set up' on each).",
        "App settings → Basic: add your Privacy Policy URL and an app icon, then Save.",
      ],
      links: [
        { label: "Meta for Developers – My Apps", url: "https://developers.facebook.com/apps" },
      ],
      problems: [
        { problem: "'Verify your account' before creating apps", fix: "Add and confirm a mobile number on your Facebook account, then try again." },
        { problem: "Your business portfolio is not in the list", fix: "You must be an Admin of the portfolio. Ask the owner to make you Admin in Business settings → People." },
      ],
    },
    {
      id: "number",
      title: "Add your WhatsApp number",
      why: "This is the number customers will see and chat with.",
      steps: [
        "App dashboard → WhatsApp → API Setup → 'Add phone number'.",
        "Fill the display name (your shop/brand name), category and description.",
        "Enter the number, choose SMS or voice call, and type the code.",
        "On the same API Setup page, copy the 'Phone number ID' and the 'WhatsApp Business Account ID'. You will paste them in step 6.",
        "Open WhatsApp Manager → Payment methods → add a card. Without it, template messages (offers, order updates) fail.",
      ],
      links: [
        { label: "WhatsApp Manager", url: "https://business.facebook.com/wa/manage/home/" },
        { label: "Meta guide: add a phone number", url: "https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started" },
      ],
      problems: [
        { problem: "OTP code not received", fix: "Choose 'Voice call' instead of SMS, and make sure the number can receive calls (not a landline extension)." },
        { problem: "Display name rejected or 'Pending'", fix: "The name must match your brand and appear on your website. Messages can still go out while it is pending, but with your number shown." },
        { problem: "Later error: 'number isn't registered on the Cloud API'", fix: "WhatsApp Manager → Phone numbers → your number → finish the registration / two-step PIN." },
        { problem: "Mixed up the two IDs", fix: "Phone number ID belongs to the number; WhatsApp Business Account ID is the account. Both are long numbers on API Setup." },
      ],
    },
    {
      id: "token",
      title: "Create ONE permanent token (system user)",
      why: "One token for all three platforms. Temporary tokens from API Setup stop working after 24 hours.",
      steps: [
        "Business settings → Users → System users → Add → name 'CRM bot' → role 'Admin' → Create.",
        "Click the system user → Assign assets → Apps: your app (Full control).",
        "Assign assets → WhatsApp accounts: your WhatsApp Business Account (Full control).",
        "Assign assets → Pages: your shop Page (Full control / Everything).",
        "Assign assets → Instagram accounts: your Instagram (Full control).",
        "Click 'Generate new token' → choose your app → Token expiration: 'Never'.",
        `Tick these permissions: ${TOKEN_PERMISSIONS.join(", ")}.`,
        "Generate → copy the token right away (Meta shows it only once). Keep it private.",
      ],
      links: [{ label: "System users", url: "https://business.facebook.com/settings/system-users" }],
      problems: [
        { problem: "A permission is missing from the list", fix: "Add that product (WhatsApp, Messenger or Instagram) to the app in step 3 first, then generate the token again." },
        { problem: "Lost the token", fix: "Just generate a new one and paste it in step 6. The old one keeps working until you revoke it." },
        { problem: "'Instagram accounts' not in Assign assets", fix: "Add the Instagram account to the business first: Business settings → Accounts → Instagram accounts → Add." },
      ],
    },
    {
      id: "connect",
      title: "Connect in this CRM",
      why: "Your store checks every value with Meta before saving.",
      steps: [
        "Below in 'Connect accounts' → WhatsApp: paste Phone number ID, WhatsApp Business Account ID and the token → Save & test.",
        "The same token also connects your Facebook Page and Instagram automatically. The message tells you what got connected.",
        "If Facebook/Instagram didn't connect: in the 'Instagram & Facebook' card, type your Page ID, leave the token blank → Save & test.",
      ],
      links: [{ label: "Find your Page ID", url: "https://www.facebook.com/help/1503421039731588" }],
      problems: [
        { problem: "'Meta could not find this ID'", fix: "Check you pasted Phone number ID and WhatsApp Business Account ID into the right boxes, with no spaces." },
        { problem: "'Token is missing a permission'", fix: "Go back to step 5: assign the asset to the system user, tick all permissions, generate a new token." },
        { problem: "'No Instagram business account linked to this Page'", fix: "Link Instagram to the Page (step 1), then press Save & test again in the Instagram & Facebook card." },
      ],
      done: s.whatsapp && s.social && s.instagram,
    },
    {
      id: "secret",
      title: "Save your App secret",
      why: "Your store uses it to prove that incoming messages really come from Meta. Without it, every message is rejected.",
      steps: [
        "Meta for Developers → your app → App settings → Basic → App secret → Show → copy.",
        "Paste it below in 'Meta webhook' → App secret → Save. Do this BEFORE step 8.",
      ],
      links: [{ label: "Meta for Developers – My Apps", url: "https://developers.facebook.com/apps" }],
      problems: [
        { problem: "'App secret is a 32-character code'", fix: "Copy only the secret (32 letters/numbers), not the App ID." },
        { problem: "You pressed 'Reset' on the App secret in Meta", fix: "The old one stops working: paste the new secret here again." },
      ],
      done: s.appSecret,
    },
    {
      id: "webhook",
      title: "Turn on webhooks (incoming messages)",
      why: "This is how customer messages, comments and delivery updates reach your CRM.",
      copy: [
        { label: "Callback URL", value: s.webhookUrl },
        { label: "Verify token", value: s.verifyToken },
      ],
      steps: [
        "WhatsApp: app → WhatsApp → Configuration → Webhook → Edit → paste Callback URL and Verify token → Verify and save.",
        "Same page → Webhook fields → Manage → Subscribe to 'messages'.",
        "Facebook: app → Messenger → Settings (or the Webhooks product) → choose 'Page' → use the same Callback URL and Verify token → subscribe to 'messages' and 'feed'.",
        "Instagram: same place → choose 'Instagram' → same Callback URL and Verify token → subscribe to 'messages' and 'comments'.",
        "Test: from another phone, send 'hi' to your WhatsApp number. It should appear in the CRM Inbox within seconds and 'Last event received' updates.",
      ],
      links: [{ label: "Meta for Developers – My Apps", url: "https://developers.facebook.com/apps" }],
      problems: [
        { problem: "'The callback URL or verify token couldn't be validated'", fix: "Open your website once (a sleeping free server wakes up), check the URL starts with https://, and copy the Verify token again without spaces." },
        { problem: "Verified, but no messages arrive", fix: "Check 'messages' is Subscribed, and save the App secret (step 7). Then press Save & test on WhatsApp again: it re-links your app to the number." },
        { problem: "Facebook/Instagram messages from customers don't arrive", fix: "Your app must be in Live mode (step 9). In Development mode Meta only sends events from people with a role on the app." },
      ],
      done: s.webhookSeen,
    },
    {
      id: "live",
      title: "Switch your app to Live mode",
      why: "Meta only sends real customers' messages and comments to apps in Live mode. For your own Page and Instagram, no App Review and no business verification are needed.",
      steps: [
        "Meta for Developers → your app → App settings → Basic: fill Privacy Policy URL (your website's privacy page), app icon and category → Save changes.",
        "At the top of the app dashboard, switch App Mode from 'Development' to 'Live'.",
        "Test from a different Instagram/Facebook account (not an admin of the app): send a DM to your shop and comment on a post. Both should appear in the CRM.",
      ],
      links: [{ label: "Meta for Developers – My Apps", url: "https://developers.facebook.com/apps" }],
      problems: [
        { problem: "The Live switch is greyed out", fix: "Add a working Privacy Policy URL, app icon and category in App settings → Basic, then try again." },
        { problem: "DMs arrive but Instagram comments don't", fix: "In Webhooks → Instagram check 'comments' is Subscribed. If Meta still sends nothing for comments, it is asking this app for Advanced Access for comments; DMs and Facebook keep working meanwhile." },
        { problem: "Only your own test messages arrive", fix: "The app is still in Development mode. Switch it to Live." },
      ],
    },
    {
      id: "templates",
      title: "Create WhatsApp templates (offers, order updates)",
      why: "Meta only allows free text within 24 hours of the customer's last message. After that you must use an approved template.",
      steps: [
        "WhatsApp Manager → Message templates → Create template.",
        "Category: 'Utility' for order updates, 'Marketing' for offers. Language: English (or Hindi/Gujarati).",
        "Write the text with variables like {{1}} for the name, {{2}} for the order number.",
        "Submit. Approval usually takes minutes to a few hours. Approved templates appear automatically in the CRM template list.",
      ],
      links: [{ label: "Message templates", url: "https://business.facebook.com/wa/manage/message-templates/" }],
      problems: [
        { problem: "Template rejected", fix: "Don't put a variable at the very start or end, avoid ALL CAPS and too many emojis, and choose the right category." },
        { problem: "Template not shown in the CRM", fix: "Only 'Approved' templates show. Wait for approval, then reopen the CRM (the list refreshes every 5 minutes)." },
        { problem: "'This customer hasn't messaged you in 24 hours'", fix: "Pick an approved template in the send form for that message." },
      ],
      done: s.templates > 0,
    },
  ];
}
