import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/*
 * The only file that talks to the AI provider (Claude). Swap the provider here.
 * The API key stays in the server environment (ANTHROPIC_API_KEY); it is never stored in the database.
 */

export class LlmError extends Error {}
export const llmConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const model = () => (process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5").trim();

let client: Anthropic | null = null;

export async function ask(system: string, user: string): Promise<string> {
  if (!llmConfigured()) throw new LlmError("AI is not set up yet. Add ANTHROPIC_API_KEY to the server environment and restart.");
  client ??= new Anthropic();
  try {
    const res = await client.beta.messages.create(
      {
        model: model(),
        max_tokens: 16000,
        // If the model declines for policy reasons, Anthropic retries on its default fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system,
        messages: [{ role: "user", content: user }],
      },
      { timeout: 60_000, maxRetries: 1 },
    );
    if (res.stop_reason === "refusal") throw new LlmError("The AI declined this request.");
    return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  } catch (e) {
    if (e instanceof LlmError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new LlmError("ANTHROPIC_API_KEY is wrong or expired.");
    if (e instanceof Anthropic.RateLimitError) throw new LlmError("The AI is busy right now. Try again in a minute.");
    if (e instanceof Anthropic.APIError) throw new LlmError(`The AI request failed (${e.status ?? "network"}). Try again.`);
    throw e;
  }
}

/** Ask for a JSON object. The prompt must tell the model to return only JSON. */
export async function askJson<T>(system: string, user: string): Promise<T> {
  const text = await ask(system, user);
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as T;
  } catch {
    throw new LlmError("The AI returned an unreadable answer. Try again.");
  }
}
