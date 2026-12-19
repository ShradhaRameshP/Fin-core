import {z} from 'zod';
export const apiBase=process.env.NEXT_PUBLIC_API_URL||'http://localhost:4000/api/v1';
export const money=(n:number|string)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(n)/100);
export const inputMoney=z.string().regex(/^\d{1,7}(\.\d{1,2})?$/,'Enter a valid amount with at most two decimals').transform(s=>{const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'))}).refine(n=>n>0&&n<=100000000,'Amount must be between ₹0.01 and ₹10,00,000');
export type User={id:string,name:string,email:string,role:string,tenant:string};
export type Session={token:string,refresh:string,user:User};
export async function call<T=any>(path:string,token?:string,method='GET',body?:any,key?:string,signal?:AbortSignal):Promise<T>{
 const response=await fetch(apiBase+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal});
 let data;try{data=await response.json()}catch{throw Error('API unavailable. Make sure the FinCore backend is running.')}
 if(!response.ok)throw Error(data?.error?.message||'Request failed');
 return data.data;
}
