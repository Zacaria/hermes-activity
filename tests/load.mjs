import { readFile } from 'node:fs/promises';

export const stub = (x) => `data:text/javascript,${encodeURIComponent(x).replaceAll("'", '%27')}`;
// Labels stand for Hermes' own translations: each is its key, or key(argument).
const labels = `new Proxy({}, {get:(_,k)=>typeof k === 'symbol' ? undefined : k})`;
const sdk = {
  host: 'globalThis.activityHost',
  usePluginI18n:
    '()=>globalThis.activityT || ((k,...a)=>{const v=globalThis.bundles.en[k];return typeof v==="function"?v(...a):v||k})',
  useI18n: `()=>({t:{common:${labels}, desktop:${labels}, notifications:{actions:${labels}}, sidebar:{row:new Proxy({},{get:(_,k)=>k==='deleteDesc'?x=>'deleteDesc('+x+')':k}), projects:new Proxy({},{get:(_,k)=>k==='movedTo'?x=>'movedTo('+x+')':k})}}})`,
  useQuery:
    'o=>o.queryKey[0]==="activity-sidebar"?(globalThis.activityKey=o.queryKey,globalThis.activityQuery||{isLoading:true}):(globalThis.activitySide?.[o.queryKey[0]]||{})',
  useValue:
    'x=>x==="profile"?globalThis.activityProfile:x==="gatewayProfile"?globalThis.activityGatewayProfile:globalThis.activityFocused||null',
  ackStoredSessionId: '(...a)=>globalThis.activityAck?.(...a)',
  randomUuid: '()=>crypto.randomUUID()',
  PROFILE_SWATCHES: '["red"]',
};

/** desktop/plugin.js with the Desktop SDK and React replaced by stand-ins. */
export async function load() {
  const source = await readFile(new URL('../desktop/plugin.js', import.meta.url), 'utf8');
  const names = source
    .match(/import \{([^}]+)\} from '@hermes\/plugin-sdk'/)[1]
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  const code = source
    .replace(
      "'@hermes/plugin-sdk'",
      `'${stub(names.map((n) => `export const ${n}=${sdk[n] || '()=>{}'}`).join('\n'))}'`,
    )
    .replace(
      "'react'",
      `'${stub('export const useState=v=>[v===null && globalThis.activityDialog ? globalThis.activityDialog : typeof v==="function"?v():v,x=>{globalThis.activityState=x}], useEffect=f=>globalThis.activityEffects?.push(f), useRef=()=>globalThis.activityRef || ({})')}'`,
    )
    .replace(
      "'react/jsx-runtime'",
      `'${stub('export const jsx=(type,props)=>({type,props}), jsxs=jsx')}'`,
    );
  return import(stub(code));
}
