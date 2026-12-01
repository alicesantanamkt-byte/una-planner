import "server-only";

type Input={input:{role:string;content:string}[];text:{format:{type:string;name:string;strict:boolean;schema:unknown}}};
export async function intelligenceCompletion(input:Input){
 const key=process.env.GROQ_API_KEY;
 if(!key)throw Object.assign(new Error("Groq não configurada"),{code:"groq_key_missing"});
 const model=process.env.GROQ_MODEL||"openai/gpt-oss-120b";
 const format=input.text.format;
 const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{
 method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
 body:JSON.stringify({model,messages:input.input.map(m=>({role:m.role==="developer"?"system":m.role,content:m.content})),response_format:{type:"json_schema",json_schema:{name:format.name,strict:true,schema:format.schema}},max_completion_tokens:3000,reasoning_effort:"low"}),
 cache:"no-store",signal:AbortSignal.timeout(25000)
 });
 if(!response.ok){const body=await response.json().catch(()=>null);const code=typeof body?.error?.code==="string"?body.error.code:"groq_http_error";throw Object.assign(new Error("Groq indisponível"),{status:response.status,code});}
 const body=await response.json();const output=body.choices?.[0]?.message?.content;
 if(typeof output!=="string"||!output.trim()||body.choices?.[0]?.finish_reason!=="stop")throw Object.assign(new Error("Resposta incompleta"),{code:"groq_incomplete"});
 return {output_text:output};
}
