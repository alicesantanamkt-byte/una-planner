"use server";
import {createServerSupabaseClient} from "@/lib/supabase/server";
import {createAdminSupabaseClient} from "@/lib/supabase/admin";
import {getClientGoogleCalendar} from "@/lib/google/client-connection";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
export async function changeProduction(id:string,state:string){
 if(!["pending","recorded","archived"].includes(state))throw Error("Estado inválido");
 const db=await createServerSupabaseClient();if(!db)throw Error("Banco indisponível");const {data:{user}}=await db.auth.getUser();if(!user)redirect("/login");
 const {data:c}=await db.from("clients").select("id").eq("user_id",user.id).single();if(!c)throw Error("Cliente indisponível");
 const {data:item}=await db.from("content_items").select("id,production_state").eq("id",id).eq("client_id",c.id).single();if(!item)throw Error("Conteúdo indisponível");
 const admin=createAdminSupabaseClient();if(!admin)throw Error("Banco indisponível");
 if(state==="archived"){
 const {data:slots,error}=await admin.from("suggested_slots").select("id,google_event_id,status,start_datetime").eq("client_id",c.id).eq("content_item_id",id).in("status",["accepted","suggested"]);if(error)throw error;
 for(const slot of slots||[]){if(slot.status==="accepted"&&slot.google_event_id&&new Date(slot.start_datetime)>new Date()){
 const calendar=await getClientGoogleCalendar(c.id);if(!calendar)throw Error("Reconecte o Google Agenda antes de cancelar esta gravação.");
 try{await calendar.events.delete({calendarId:"primary",eventId:slot.google_event_id});}catch(e:any){if(![404,410].includes(Number(e?.code||e?.response?.status)))throw Error("Não foi possível cancelar a gravação no Google Agenda.");}
 const {error:de}=await admin.from("calendar_events").delete().eq("client_id",c.id).eq("source","google").eq("external_id",slot.google_event_id);if(de)throw de;
 }}
 const {error:se}=await admin.from("suggested_slots").update({status:"expired"}).eq("client_id",c.id).eq("content_item_id",id).in("status",["suggested","accepted"]);if(se)throw se;
 }else if(state==="recorded"){const {error}=await admin.from("suggested_slots").update({status:"expired"}).eq("client_id",c.id).eq("content_item_id",id).eq("status","suggested");if(error)throw error;}
 const {error}=await admin.from("content_items").update({production_state:state}).eq("client_id",c.id).eq("id",id);if(error)throw error;
 for(const p of ["/app/tasks","/app/calendar","/app/month","/app"])revalidatePath(p);
}
