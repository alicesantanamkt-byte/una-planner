import {categories,validCategory} from "@/lib/intelligence";
export type ImportedQuestion={category:string;prompt:string;options:string[]};
export function parseQuestions(raw:string):ImportedQuestion[]{
 if(raw.length>150000)throw new Error("Arquivo muito grande.");
 const obj=JSON.parse(raw);const items=Array.isArray(obj)?obj:obj?.questions;
 if(!Array.isArray(items)||items.length<1||items.length>50)throw new Error("Inclua de 1 a 50 perguntas.");
 const seen=new Set<string>();
 return items.map((x:any,i:number)=>{
 const category=typeof x?.category==="string"?x.category.trim():"",prompt=typeof x?.prompt==="string"?x.prompt.trim():"";
 if(!validCategory(category)||!prompt||prompt.length>1000||!Array.isArray(x.options)||x.options.some((v:unknown)=>typeof v!=="string"))throw new Error("Pergunta "+(i+1)+": categoria, texto ou opções inválidos.");
 const options=x.options.map((v:string)=>v.trim());
 if(options.length===1||options.length>10||options.some((v:string)=>!v||v.length>250)||new Set(options.map((v:string)=>v.toLowerCase())).size!==options.length)throw new Error("Pergunta "+(i+1)+": informe zero ou de 2 a 10 alternativas distintas.");
 const key=prompt.toLowerCase();if(seen.has(key))throw new Error("Pergunta repetida no arquivo: "+(i+1));seen.add(key);
 return {category,prompt,options};
 });
}
export const sample=JSON.stringify({questions:[{category:categories[0],prompt:"Qual dúvida você mais escuta do seu público?",options:["Sobre o investimento","Sobre o processo","Sobre o resultado","Outra"]}]},null,2);
