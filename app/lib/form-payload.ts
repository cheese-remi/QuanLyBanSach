export type FormAnswer={itemId:string;title:string;type:string;value:string|string[]}
export type FormQuestion={itemId:string;title:string;type:string;choices:string[]}
export type FormPayload={schemaVersion:1;formId:string;formTitle?:string;responseId:string;submittedAt:string;answers:FormAnswer[];catalog?:FormQuestion[]}
const text=(value:unknown,max=10000):value is string=>typeof value==='string'&&value.length<=max
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
export function validFormPayload(body:unknown):body is FormPayload{
 if(!record(body)||body.schemaVersion!==1||!text(body.formId,250)||!body.formId.trim()||!text(body.responseId,500)||!body.responseId.trim()||!text(body.submittedAt,100)||!Number.isFinite(Date.parse(body.submittedAt))||!Array.isArray(body.answers)||body.answers.length>300)return false
 if(!body.answers.every(a=>record(a)&&text(a.itemId,100)&&text(a.title)&&text(a.type,100)&&(text(a.value,30000)||(Array.isArray(a.value)&&a.value.length<=100&&a.value.every(v=>text(v,30000))))))return false
 if(body.catalog!==undefined&&(!Array.isArray(body.catalog)||body.catalog.length>300||!body.catalog.every(q=>record(q)&&text(q.itemId,100)&&text(q.title)&&text(q.type,100)&&Array.isArray(q.choices)&&q.choices.length<=500&&q.choices.every(c=>text(c)))))return false
 return body.formTitle===undefined||text(body.formTitle)
}
