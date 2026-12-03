import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { exchangeCodeForTokens } from "@/lib/google/calendar";
import { encryptSecret } from "@/lib/crypto";
import { syncClientGoogleCalendar } from "@/lib/google/sync-client-calendar";
import { ensureGoogleCalendarWatch } from "@/lib/google/calendar-watch";

export async function GET(request:NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({error:"Supabase não configurado."},{status:500});

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");

  if (error) return NextResponse.redirect(new URL("/app/settings?google=denied", process.env.APP_URL));
  if (!code || !state) return NextResponse.redirect(new URL("/app/settings?google=invalid", process.env.APP_URL));

  const {data:authData} = await supabase.auth.getUser();
  if (!authData.user) return NextResponse.redirect(new URL("/login", process.env.APP_URL));

  const {data:stateRow} = await supabase
    .from("oauth_states")
    .select("id,user_id")
    .gte("created_at",new Date(Date.now()-10*60*1000).toISOString())
    .eq("provider","google_calendar")
    .eq("state",state)
    .eq("user_id",authData.user.id)
    .maybeSingle();

  if (!stateRow) return NextResponse.redirect(new URL("/app/settings?google=state_error", process.env.APP_URL));

  const {data:consumed,error:consumeError}=await supabase.from("oauth_states").delete().eq("id",stateRow.id).eq("user_id",authData.user.id).select("id").maybeSingle();
  if(consumeError || !consumed) return NextResponse.redirect(new URL("/app/settings?google=state_error",process.env.APP_URL));

  let tokens:Awaited<ReturnType<typeof exchangeCodeForTokens>>;
  try{tokens=await exchangeCodeForTokens(code);}catch{console.error("Google Calendar authorization exchange failed");return NextResponse.redirect(new URL("/app/settings?google=invalid",process.env.APP_URL));}
  const encryptedAccess = tokens.access_token ? encryptSecret(tokens.access_token) : null;
  const encryptedRefresh = tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null;

  const {data:client} = await supabase
    .from("clients")
    .select("id")
    .eq("user_id",authData.user.id)
    .single();

  if(!client) return NextResponse.redirect(new URL("/app/settings?google=client_error", process.env.APP_URL));

  const {error:upsertError}=await supabase.from("calendar_connections").upsert({
    client_id: client.id,
    provider: "google",
    access_token_encrypted: encryptedAccess,
    refresh_token_encrypted: encryptedRefresh,
    expiry_date: tokens.expiry_date || null,
    scope: tokens.scope || null,
    connected_at: new Date().toISOString(),
    auto_sync_enabled:true
  }, { onConflict: "client_id,provider" });

  if(upsertError) return NextResponse.redirect(new URL("/app/settings?google=save_error", process.env.APP_URL));

  try{
    await syncClientGoogleCalendar(client.id);
    await ensureGoogleCalendarWatch(client.id);
  }catch(error){
    console.error("Initial Google Calendar automatic sync setup failed");
  }

  return NextResponse.redirect(new URL("/app/settings?google=connected", process.env.APP_URL));
}
