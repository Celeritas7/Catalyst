// OL-3A2B REVIEW ONLY: explicit entrypoint for the existing catalyst-sentence slug
// after the exact inactive KG OL1B/OL2/R1A backend is installed.
// Do not deploy the default historical index for the OL3 restricted release.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { makeOL3LegacyHandler } from './ol3-legacy.ts';
const env=(key:string)=>Deno.env.get(key);
const url=env('SUPABASE_URL')!;
Deno.serve(makeOL3LegacyHandler({
 env,fetch,
 userClient:(authHeader:string)=>createClient(url,env('SUPABASE_ANON_KEY')!,{
  global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false},
 }),
 adminClient:()=>createClient(url,env('SUPABASE_SERVICE_ROLE_KEY')!,{
  auth:{persistSession:false,autoRefreshToken:false},
 }),
}));
