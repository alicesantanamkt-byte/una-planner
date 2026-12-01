"use server";
import {createServerSupabaseClient} from "@/lib/supabase/server";
import {createAdminSupabaseClient} from "@/lib/supabase/admin";
import {getClientGoogleCalendar} from "@/lib/google/client-connection";
import {revalidatePath} from "next/cache";
import {needsRecording} from "@/lib/production";
export async function rescheduleRecording(id:string,date:string,clock:string){
 try{
 const db=await createServerSupabaseClient();if(!db)throw Error("db");const {data:{user}}=await db.auth.getUser();if(!user)return {ok:false,message:"Entre novamente na sua conta."};
 const {data:c}=await db.from("clients").select("id").eq("user_id",user.id).single();if(!c)throw Error("client");
 const {data:item}=await db.from("content_items").select("id,title,format,production_state,publish_at,estimated_minutes").eq("client_id",c.id).eq("id",id).single();if(!item||item.production_state!=="pending"||!needsRecording(item.format))return {ok:false,message:"Conteúdo não disponível para gravação."};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))return {ok:false,message:"Escolha uma data e um horário válidos."};
 const start=new Date(date+"T"+clock+":00-03:00"),end=new Date(+start+Math.max(1,item.estimated_minutes||15)*60000);
 if(!Number.isFinite(+start)||start<=new Date())return {ok:false,message:"Escolha um horário futuro."};
 if(item.publish_at&&end>new Date(item.publish_at))return {ok:false,message:"A gravação precisa terminar antes da publicação. Solicite à UNA a revisão da data editorial."};
 const admin=createAdminSupabaseClient();if(!admin)throw Error("db");
 const {data:old,error:oe}=await admin.from("suggested_slots").select("id,google_event_id").eq("client_id",c.id).eq("content_item_id",id).eq("status","accepted").maybeSingle();if(oe)throw oe;
 const {data:events,error:ee}=await admin.from("calendar_events").select("external_id,metadata_json").eq("client_id",c.id).lt("start_datetime",end.toISOString()).gt("end_datetime",start.toISOString());if(ee)throw ee;
 if((events||[]).some(e=>!(old&&(e.metadata_json?.suggestion_id===old.id||(old.google_event_id&&e.external_id===old.google_event_id)))))return {ok:false,message:"Existe outro compromisso neste horário."};
 const {data:busy,error:be}=await admin.from("suggested_slots").select("id").eq("client_id",c.id).eq("status","accepted").lt("start_datetime",end.toISOString()).gt("end_datetime",start.toISOString());if(be)throw be;if((busy||[]).some(s=>s.id!==old?.id))return {ok:false,message:"Já existe uma gravação neste horário."};
 const calendar=await getClientGoogleCalendar(c.id);if(old?.google_event_id&&!calendar)return {ok:false,message:"Reconecte o Google Agenda antes de alterar este compromisso."};
 const slotId=old?.id||crypto.randomUUID(),eventId=old?.google_event_id||"una"+slotId.replace(/-/g,"");let googleId:string|null=null;
 const body={summary:"Gravação UNA · "+item.title,start:{dateTime:start.toISOString(),timeZone:"America/Sao_Paulo"},end:{dateTime:end.toISOString(),timeZone:"America/Sao_Paulo"}};
 if(calendar){const result=old?.google_event_id?await calendar.events.patch({calendarId:"primary",eventId,requestBody:body}):await calendar.events.insert({calendarId:"primary",requestBody:{...body,id:eventId}});googleId=result.data.id||eventId;}
 const {error:se}=await admin.from("suggested_slots").upsert({id:slotId,client_id:c.id,content_item_id:id,start_datetime:start.toISOString(),end_datetime:end.toISOString(),status:"accepted",score:100,google_event_id:googleId,reason_json:{manual:true}},{onConflict:"id"});if(se)throw se;
 const {error:ce}=await admin.from("calendar_events").upsert({client_id:c.id,source:googleId?"google":"manual",external_id:googleId||slotId,title:body.summary,start_datetime:start.toISOString(),end_datetime:end.toISOString(),protected:true,capture_allowed:false,metadata_json:{created_by_una:true,suggestion_id:slotId}},{onConflict:"client_id,source,external_id"});if(ce)throw ce;
 await admin.from("suggested_slots").update({status:"expired"}).eq("client_id",c.id).eq("content_item_id",id).eq("status","suggested");
 for(const p of ["/app/tasks","/app/calendar","/app"])revalidatePath(p);return {ok:true,message:"Gravação agendada."};
 }catch(e:any){console.error("Manual recording scheduling failed",{status:Number(e?.response?.status)||undefined});return {ok:false,message:e?.response?.data?.error==="invalid_grant"?"Reconecte o Google Agenda nas configurações.":"Não foi possível salvar. Confira sua agenda antes de tentar novamente."};}
}
