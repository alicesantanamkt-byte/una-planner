'use client';

import { useState, useTransition } from "react";
import { acceptSuggestion, rejectSuggestion } from "./actions";

export function SuggestionActions({id,status}:{id:string;status:string}){
  const [pending,startTransition]=useTransition();
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");

  if(status==="accepted"){
    return <span className="pill pill-ok">aceito</span>;
  }
  if(status==="rejected"){
    return <span className="pill">rejeitado</span>;
  }

  return <div style={{display:"grid",gap:8,minWidth:180}}>
    <div style={{display:"flex",gap:8}}>
      <button
        className="btn btn-primary"
        disabled={pending}
        onClick={()=>startTransition(async()=>{setError("");try{const result=await acceptSuggestion(id);if(result?.ok===false)setError(result.message||"Não foi possível confirmar.");}catch{setError("Não foi possível confirmar. Tente novamente.");}})}
      >
        {pending?"Salvando...":"Aceitar"}
      </button>
      <button
        className="btn btn-soft"
        disabled={pending}
        onClick={()=>startTransition(async()=>{setError("");try{await rejectSuggestion(id,reason);}catch{setError("Não foi possível recusar. Tente novamente.");}})}
      >
        Não consigo
      </button>
    </div>
    {error&&<div role="alert" style={{fontSize:13,color:"#8a3528"}}>{error} <a href="/app/settings">Abrir configurações</a></div>}
    <input
      value={reason}
      onChange={e=>setReason(e.target.value)}
      placeholder="Motivo opcional"
    />
  </div>;
}
