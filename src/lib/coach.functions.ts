import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface CoachRequest {
  module: "leaks" | "budget" | "friction" | "purchase" | "strategy";
  input: Json;
  /** true = ignorera cachen och generera om (bara på uttryckligt användarklick) */
  force?: boolean;
}

export interface CoachResponse {
  payload: Json;
  cached: boolean;
  created_at: string;
  input_hash: string;
}

export const runCoachModule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: CoachRequest) => {
    const shape = z.object({ module: z.enum(["leaks","budget","friction","purchase","strategy"]), force: z.boolean().optional() });
    shape.parse(data);
    const json = JSON.stringify(data.input);
    if (typeof json !== "string" || new TextEncoder().encode(json).length > 24_000) {
      throw new Error("Underlaget är för stort eller saknas.");
    }
    return data;
  })
  .handler(async ({ data, context }): Promise<CoachResponse> => {
    const { sha256Hex, callCoachModel } = await import("@/lib/coach.server");
    const { supabase, userId } = context;
    const inputHash = await sha256Hex(`${data.module}:${JSON.stringify(data.input)}`);

    if (!data.force) {
      const { data: cached } = await supabase
        .from("ai_insights")
        .select("payload, created_at")
        .eq("module", data.module)
        .eq("input_hash", inputHash)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cached) {
        return {
          payload: cached.payload as Json,
          cached: true,
          created_at: String(cached.created_at),
          input_hash: inputHash,
        };
      }
    }

    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("AI-nyckeln saknas på servern.");

    const { reserveAiRequest } = await import("@/lib/ai-budget.server");
    await reserveAiRequest(userId);
    const payload = (await callCoachModel(data.module, data.input, apiKey)) as Json;

    const { error } = await supabase
      .from("ai_insights")
      .upsert(
        { user_id: userId, module: data.module, input_hash: inputHash, payload } as never,
        { onConflict: "user_id,module,input_hash" },
      );
    if (error) throw new Error(error.message);

    return {
      payload,
      cached: false,
      created_at: new Date().toISOString(),
      input_hash: inputHash,
    };
  });
