import {ownerId,fail,checkOrigin,readBounded,drained} from '@/lib/server-store';
import {hrIdentity} from '@/lib/hr-store';
import {getFavorites,saveFavorites,cleanFavorites} from '@/lib/menu-favorites-store';
export const dynamic='force-dynamic';

// The flagged sub-menus of the signed-in login (every login keeps its own, on whatever computer it signs in from).
export async function GET(){try{
 const owner=await ownerId(),actor=await hrIdentity(owner);
 return Response.json({ids:await getFavorites(owner,actor.username)},{headers:{'Cache-Control':'no-store'}});
}catch(error){return fail(error);}}
async function putHandler(request:Request){try{
 const owner=await ownerId();checkOrigin(request);const actor=await hrIdentity(owner);
 const input=JSON.parse(new TextDecoder().decode(await readBounded(request,5000))) as {ids?:unknown};
 return Response.json({ids:await saveFavorites(owner,actor.username,cleanFavorites(input?.ids))});
}catch(error){if(error instanceof SyntaxError)return Response.json({error:'Invalid request.'},{status:400});return fail(error);}}
export const PUT=drained(putHandler);
