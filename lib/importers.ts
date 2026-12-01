import * as XLSX from "xlsx";

export type ImportedContent = {
  title: string;
  format?: string;
  publishAt?: string;
  estimatedMinutes?: number;
  preferredLocation?: string;
  development?: Record<string,string>;
};

function normalizeKey(value:unknown){
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"")
    .replace(/\s+/g," ")
    .trim();
}

const TITLE_PATTERNS = ["titulo","tema","conteudo","assunto","pauta","post"];
const FORMAT_PATTERNS = ["formato","tipo","midia","mídia"];
const DATE_PATTERNS = ["data","publicacao","postagem","publicar"];
const LOCATION_PATTERNS = ["local","ambiente","onde gravar"];
const DURATION_PATTERNS = ["duracao","tempo","minutos","tempo estimado"];

function headerMatches(value:unknown, patterns:string[]){
  const normalized = normalizeKey(value);
  return patterns.some(pattern => normalized.includes(normalizeKey(pattern)));
}

function findHeaderRow(rows:unknown[][]){
  const maxScan = Math.min(rows.length,20);
  for(let i=0;i<maxScan;i++){
    const row = rows[i] || [];
    const hasTitle = row.some(cell=>headerMatches(cell,TITLE_PATTERNS));
    const hasDateOrFormat = row.some(cell=>headerMatches(cell,DATE_PATTERNS) || headerMatches(cell,FORMAT_PATTERNS));
    if(hasTitle && hasDateOrFormat) return i;
  }
  return 0;
}

function columnIndex(headers:unknown[], patterns:string[]){
  return headers.findIndex(header=>headerMatches(header,patterns));
}

function cell(row:unknown[], index:number){
  return index >= 0 ? row[index] : undefined;
}

function asText(value:unknown){
  if(value === null || value === undefined) return "";
  if(value instanceof Date) return value.toISOString();
  return String(value).trim();
}

function toIsoDate(value:unknown):string|undefined{
  if(value === null || value === undefined || value === "") return undefined;

  if(value instanceof Date && !Number.isNaN(value.getTime())){
    return value.toISOString();
  }

  if(typeof value === "number"){
    const parsed = XLSX.SSF.parse_date_code(value);
    if(parsed){
      return new Date(Date.UTC(parsed.y,parsed.m-1,parsed.d,parsed.H||12,parsed.M||0,parsed.S||0)).toISOString();
    }
  }

  const raw = String(value).trim();

  const brNoYear = raw.match(/^(\d{1,2})[\/-](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if(brNoYear){
    const year = new Date().getUTCFullYear();
    const month = Number(brNoYear[2]);
    const day = Number(brNoYear[1]);
    const hour = brNoYear[3] ? Number(brNoYear[3]) : 12;
    const minute = brNoYear[4] ? Number(brNoYear[4]) : 0;
    if(month >= 1 && month <= 12 && day >= 1 && day <= 31){
      const date = new Date(Date.UTC(year,month-1,day,hour,minute));
      if(date.getUTCFullYear()===year && date.getUTCMonth()===month-1 && date.getUTCDate()===day){
        return date.toISOString();
      }
    }
    return undefined;
  }

  const br = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if(br){
    const year = Number(br[3].length === 2 ? `20${br[3]}` : br[3]);
    const month = Number(br[2]);
    const day = Number(br[1]);
    const hour = br[4] ? Number(br[4]) : 12;
    const minute = br[5] ? Number(br[5]) : 0;
    if(month >= 1 && month <= 12 && day >= 1 && day <= 31){
      const date = new Date(Date.UTC(year,month-1,day,hour,minute));
      if(date.getUTCFullYear()===year && date.getUTCMonth()===month-1 && date.getUTCDate()===day){
        return date.toISOString();
      }
    }
    return undefined;
  }

  const isoLike = /^\d{4}-\d{2}-\d{2}/.test(raw);
  if(isoLike){
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }

  return undefined;
}

export function parseSpreadsheet(buffer:ArrayBuffer):ImportedContent[]{
  const wb = XLSX.read(buffer,{type:"array",cellDates:true});
  const ws = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws,{header:1,defval:"",raw:true});
  if(!matrix.length) return [];

  const headerRowIndex = findHeaderRow(matrix);
  const headers = matrix[headerRowIndex] || [];

  const titleIndex = headers.findIndex(h=>["titulo","tema","assunto","pauta"].includes(normalizeKey(h)))>=0?headers.findIndex(h=>["titulo","tema","assunto","pauta"].includes(normalizeKey(h))):columnIndex(headers,TITLE_PATTERNS);
  const formatIndex = columnIndex(headers,FORMAT_PATTERNS);
  const dateIndex = columnIndex(headers,DATE_PATTERNS);
  const locationIndex = columnIndex(headers,LOCATION_PATTERNS);
  const durationIndex = columnIndex(headers,DURATION_PATTERNS);

  if(titleIndex < 0) return [];

  return matrix.slice(headerRowIndex+1).map(row=>{
    const title = asText(cell(row,titleIndex));
    const format = asText(cell(row,formatIndex));
    const location = asText(cell(row,locationIndex));
    const durationRaw = asText(cell(row,durationIndex));
    const duration = Number((durationRaw.match(/\d+/)||[])[0] || 15);

    return {
      title,
      format: format || undefined,
      publishAt: toIsoDate(cell(row,dateIndex)),
      estimatedMinutes: Number.isFinite(duration) && duration > 0 ? duration : 15,
      preferredLocation: location || undefined,
      development:Object.fromEntries(headers.map((h,i)=>[asText(h),asText(row[i])]).filter(([h,v],i)=>h&&v&&/roteiro|desenvolvimento|copy|legenda|gancho|cta|orienta|gravacao|texto na tela|slide|conteudo|briefing/i.test(normalizeKey(h))&&!["tema","titulo"].includes(normalizeKey(h))))
    };
  }).filter(item=>item.title);
}
