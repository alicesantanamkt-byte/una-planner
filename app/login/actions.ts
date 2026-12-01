'use server';

import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function login(formData: FormData) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase não configurado.");

  const email = String(formData.get("email") || "");
  const password = String(formData.get("password") || "");

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?error=invalid");

  const {data:profile,error:profileError}=await supabase.from("profiles").select("role").eq("id",data.user!.id).maybeSingle();
  if(profileError) throw new Error("Não foi possível verificar seu perfil.");
  redirect(profile?.role==="admin"?"/admin":"/app");
}

export async function logout() {
  const supabase = await createServerSupabaseClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/login");
}
