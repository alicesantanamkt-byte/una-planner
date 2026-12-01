'use server';

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getClientGoogleCalendar } from "@/lib/google/client-connection";
import { needsRecording } from "@/lib/production";
import { generateSuggestions } from "@/lib/suggestion-engine";

async function getOwnedSuggestion(id:string){
  const supabase = await createServerSupabaseClient();
  if(!supabase) throw new Error("Supabase não configurado.");

  const {data:authData} = await supabase.auth.getUser();
  if(!authData.user) redirect("/login");

  const {data:suggestion,error} = await supabase
    .from("suggested_slots")
    .select("id,client_id,status,start_datetime,end_datetime,content_item_id,content_items(title,production_state),clients!inner(user_id)")
    .eq("id",id)
    .eq("clients.user_id",authData.user.id)
    .maybeSingle();

  if(error || !suggestion) throw new Error("Sugestão não encontrada.");
  return suggestion;
}

export async function acceptSuggestion(id:string){
  const suggestion = await getOwnedSuggestion(id);
  if(suggestion.status==="accepted")return {ok:true};
  if(suggestion.status !== "suggested" || (suggestion as any).content_items?.production_state!=="pending" || new Date(suggestion.start_datetime)<=new Date()) return {ok:false,message:"Sugestão não está mais disponível. Recalcule os horários."};

  const admin = createAdminSupabaseClient();
  if(!admin) throw new Error("Configuração interna indisponível.");

  const {data:already}=await admin.from("suggested_slots").select("id").eq("content_item_id",suggestion.content_item_id).eq("status","accepted").limit(1);if(already?.length)return {ok:false,message:"Este conteúdo já tem outro horário confirmado."};
  try {
  const {data:busy,error:busyError}=await admin.from("suggested_slots").select("id").eq("client_id",suggestion.client_id).eq("status","accepted").lt("start_datetime",suggestion.end_datetime).gt("end_datetime",suggestion.start_datetime);if(busyError)throw busyError;if(busy?.length)return {ok:false,message:"Já existe uma gravação neste horário."};
  const {data:events,error:eventCheck}=await admin.from("calendar_events").select("external_id,metadata_json").eq("client_id",suggestion.client_id).lt("start_datetime",suggestion.end_datetime).gt("end_datetime",suggestion.start_datetime);if(eventCheck)throw eventCheck;if(events?.some(e=>e.metadata_json?.suggestion_id!==suggestion.id&&e.external_id!=="una"+suggestion.id.replace(/-/g,"")))return {ok:false,message:"Existe um compromisso neste horário. Recalcule os horários."};
  const calendar = await getClientGoogleCalendar(suggestion.client_id);
  let googleEventId:string|null = null;

  if(calendar){
    const inserted = await calendar.events.insert({
      calendarId:"primary",
      requestBody:{
        id:"una"+suggestion.id.replace(/-/g,""),
        summary:`Gravação UNA · ${(suggestion as any).content_items?.title || "Conteúdo"}`,
        description:"Evento criado automaticamente pelo UNA Planner.",
        start:{dateTime:suggestion.start_datetime,timeZone:"America/Sao_Paulo"},
        end:{dateTime:suggestion.end_datetime,timeZone:"America/Sao_Paulo"}
      }
    }).catch(async (err:any)=>{if(Number(err?.response?.status||err?.code)===409)return calendar.events.get({calendarId:"primary",eventId:"una"+suggestion.id.replace(/-/g,"")});throw err;});
    googleEventId = inserted.data.id || null;

    if(googleEventId){
      const {error:eventError} = await admin.from("calendar_events").upsert({
        client_id:suggestion.client_id,
        source:"google",
        external_id:googleEventId,
        title:`Gravação UNA · ${(suggestion as any).content_items?.title || "Conteúdo"}`,
        start_datetime:suggestion.start_datetime,
        end_datetime:suggestion.end_datetime,
        location:null,
        protected:true,
        capture_allowed:false,
        metadata_json:{created_by_una:true,suggestion_id:suggestion.id}
      }, {onConflict:"client_id,source,external_id"});
      if(eventError) throw eventError;
    }
  }

  if(!calendar){const {error}=await admin.from("calendar_events").upsert({client_id:suggestion.client_id,source:"manual",external_id:suggestion.id,title:"Gravação UNA · "+((suggestion as any).content_items?.title||"Conteúdo"),start_datetime:suggestion.start_datetime,end_datetime:suggestion.end_datetime,protected:true,capture_allowed:false,metadata_json:{created_by_una:true,suggestion_id:suggestion.id}},{onConflict:"client_id,source,external_id"});if(error)throw error;}
  const {error:updateError} = await admin
    .from("suggested_slots")
    .update({status:"accepted",google_event_id:googleEventId})
    .eq("id",suggestion.id);
  if(updateError) throw updateError;

  revalidatePath("/app");
  revalidatePath("/app/tasks");
  revalidatePath("/app/suggestions");
  revalidatePath("/app/calendar");
  return {ok:true};
  }catch(err:any){const grant=err?.response?.data?.error==="invalid_grant"||err?.message==="invalid_grant";console.error("Recording confirmation failed",{code:grant?"invalid_grant":"calendar_or_database_error",status:Number(err?.response?.status)||undefined});return {ok:false,message:grant?"A autorização do Google Agenda expirou. Reconecte sua conta nas Configurações e tente novamente. O horário não foi confirmado.":"Não foi possível confirmar a gravação. Confira sua agenda e tente novamente."};}
}

export async function rejectSuggestion(id:string, reason?:string){
  const suggestion = await getOwnedSuggestion(id);if(suggestion.status!=="suggested")return;
  const admin = createAdminSupabaseClient();
  if(!admin) throw new Error("Configuração interna indisponível.");

  const {data:existing} = await admin
    .from("suggested_slots")
    .select("reason_json")
    .eq("id",suggestion.id)
    .single();

  const {error:updateError} = await admin
    .from("suggested_slots")
    .update({
      status:"rejected",
      reason_json:{
        ...((existing?.reason_json && typeof existing.reason_json === "object") ? existing.reason_json : {}),
        rejection_reason:reason || "cliente não conseguiu neste horário"
      }
    })
    .eq("id",suggestion.id);
  if(updateError) throw updateError;

  revalidatePath("/app");
  revalidatePath("/app/suggestions");
  revalidatePath("/app/tasks");
}

export async function requestRecalculation(){
  const supabase = await createServerSupabaseClient();
  if(!supabase) redirect("/app/tasks?calc=error");

  const {data:authData} = await supabase.auth.getUser();
  if(!authData.user) redirect("/login");

  const {data:client,error:clientError} = await supabase
    .from("clients")
    .select("id,work_start_time,work_end_time,active_weekdays,recording_mode")
    .eq("user_id",authData.user.id)
    .maybeSingle();

  if(clientError || !client) redirect("/app/tasks?calc=error");

  const [{data:contents,error:contentsError},{data:events,error:eventsError},{data:decisions,error:decisionsError}] = await Promise.all([
    supabase
      .from("content_items")
      .select("id,title,format,publish_at,estimated_minutes,preferred_location,status")
      .eq("client_id",client.id)
      .in("status",["pending","planned"])
      .eq("production_state","pending")
      .not("publish_at","is",null)
      .order("publish_at",{ascending:true}),
    supabase
      .from("calendar_events")
      .select("start_datetime,end_datetime,location,protected")
      .eq("client_id",client.id)
      .order("start_datetime",{ascending:true}),
    supabase
      .from("suggested_slots")
      .select("content_item_id,start_datetime,status")
      .eq("client_id",client.id)
      .in("status",["accepted","rejected"])
  ]);

  if(contentsError || eventsError || decisionsError) redirect("/app/tasks?calc=error");
  if(!(contents || []).length) redirect("/app/tasks?calc=empty");

  try{
    const acceptedContentIds = new Set(
      (decisions || []).filter((d:any)=>d.status==="accepted").map((d:any)=>d.content_item_id)
    );
    const rejectedRows=(decisions || []).filter((d:any)=>d.status==="rejected" && d.content_item_id && d.start_datetime);
    const rejectedPairs = new Set(
      rejectedRows.map((d:any)=>`${d.content_item_id}|${new Date(d.start_datetime).toISOString()}`)
    );
    const rejectedTimesByContent=new Map<string,Date[]>();
    for(const row of rejectedRows){
      const list=rejectedTimesByContent.get(row.content_item_id) || [];
      list.push(new Date(row.start_datetime));
      rejectedTimesByContent.set(row.content_item_id,list);
    }

    const pendingContents = (contents || []).filter((c:any)=>!acceptedContentIds.has(c.id)&&needsRecording(c.format)&&new Date(c.publish_at)>new Date());

    const generated = generateSuggestions(
      pendingContents,
      events || [],
      client,
      {rejectedPairs,rejectedTimesByContent,rejectionBufferMinutes:90}
    );

    const admin = createAdminSupabaseClient();
    if(!admin) redirect("/app/tasks?calc=error");

    const {error:deleteError} = await admin
      .from("suggested_slots")
      .delete()
      .eq("client_id",client.id)
      .eq("status","suggested");
    if(deleteError) throw deleteError;

    const rows = generated.map((item:any)=>({
      content_item_id:item.content.id,
      client_id:client.id,
      start_datetime:item.slot.start.toISOString(),
      end_datetime:new Date(item.slot.start.getTime() + (item.content.estimated_minutes || 15)*60000).toISOString(),
      score:item.score,
      status:"suggested",
      reason_json:{reasons:Array.isArray(item.reasons)?item.reasons:[]}
    }));

    if(rows.length){
      const {error:insertError} = await admin.from("suggested_slots").insert(rows);
      if(insertError) throw insertError;
    }

    revalidatePath("/app");
    revalidatePath("/app/suggestions");
    redirect(`/app/tasks?calc=${rows.length ? "ok" : "none"}&count=${rows.length}`);
  }catch(error:any){
    if(error?.digest?.startsWith?.("NEXT_REDIRECT")) throw error;
    console.error("Suggestion recalculation failed");
    redirect("/app/tasks?calc=error");
  }
}
