import { supabaseAdmin } from "@/integrations/supabase/client.server";

export async function reserveAiRequest(userId: string): Promise<void> {
  const { data: reserved, error } = await supabaseAdmin.rpc("reserve_ai_request", { p_user: userId });
  if (error) throw new Error("AI-tjänstens kapacitet kunde inte kontrolleras.");
  if (!reserved) throw new Error("Dagens gräns för AI-förfrågningar är nådd.");
}
