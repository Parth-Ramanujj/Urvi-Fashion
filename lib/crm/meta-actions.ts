"use server";
import { createMetaCampaign, testMetaPixel } from "@/lib/meta";
import { requireUser } from "@/lib/auth";
import { fail, run, str } from "@/lib/server-utils";
import { external, oneOf } from "./shared";

export async function testMetaConnection() {
  return run(async () => {
    await requireUser("admin");
    return external(testMetaPixel);
  });
}

export async function createMetaCampaignAction(input: { name: string; objective?: string; dailyBudget?: number }) {
  return run(async () => {
    await requireUser("admin");
    const name = str(input.name, 120);
    if (name.length < 3) fail("Give the campaign a name");
    const objective = oneOf(input.objective ?? "OUTCOME_SALES", ["OUTCOME_SALES", "OUTCOME_TRAFFIC", "OUTCOME_ENGAGEMENT", "OUTCOME_AWARENESS"] as const, "objective");
    const budget = Number(input.dailyBudget ?? 0);
    if (!Number.isFinite(budget) || budget < 0 || budget > 10_000_000) fail("Enter a valid daily budget");
    return external(() => createMetaCampaign({ name, objective, dailyBudget: budget }));
  });
}
