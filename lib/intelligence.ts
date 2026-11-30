export const categories = ["Público","Posicionamento","Método","Diferenciação","Bastidores","Comercial","Transformação","Repertório"] as const;
export const statuses = {new:"Novo",reviewed:"Analisado",idea:"Pauta identificada",published:"Publicado"} as const;
export function validCategory(value:string){return categories.some(c=>c===value);}
