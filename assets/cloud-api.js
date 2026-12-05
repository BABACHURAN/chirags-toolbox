"use strict";
/* Shared cloud module — Chirag's Toolbox (v1.2.6).
   Everything the toolbox needs for its ONE cloud capability — the
   Cloudflare Worker that removes photo backgrounds — lives here so a
   future tool (e.g. a standalone AI Background Remover) reuses it
   instead of copying Passport Photo Studio's code again:
     - public API endpoint + public Turnstile site key configuration
     - lazy loading of the official Turnstile script
     - the Turnstile widget lifecycle (one fresh single-use token per
       operation, widget removed afterwards, cancellation, timeouts)
     - upload validation (size + type) for callers that need it
     - the POST itself: token header, raw body, timeout, abort
       passthrough, response validation, friendly typed errors
   It is loaded on demand (TOOL_DEPS in index.html) only by tools that
   offer the cloud step — never at app startup, never for offline
   editing, and the Turnstile script itself is never cached in the
   offline pack. NO private secrets live here: the site key is public
   by design (it only identifies this site's widget); the Turnstile
   secret exists solely inside the Cloudflare Worker.
   Pure configuration and error helpers live between the CLOUD-CORE
   markers for Node testing. No framework, no build step. */
/*CLOUD-CORE-START*/
const CLOUD_BG_API="https://chirags-toolbox-api.city16448.workers.dev/remove-background";
const CLOUD_TURNSTILE_KEY="0x4AAAAAAGhgQ1XLkFI1o6LN";
const CLOUD_TURNSTILE_SRC="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const CLOUD_TURNSTILE_ACTION="remove_background";
const CLOUD_MAX_UPLOAD=5*1024*1024;
const CLOUD_FETCH_TIMEOUT_MS=60000;
const CLOUD_VERIFY_WAIT_MS=120000;
const CLOUD_SCRIPT_TIMEOUT_MS=20000;
const CLOUD_UPLOAD_TYPES=["image/jpeg","image/png","image/webp"];
/* Typed error for every cloud failure. cloudCode is one of:
   "blocked" (Turnstile script could not load), "failed" (widget error
   / verification did not pass), "expired", "verify-timeout",
   "cancelled", "timeout" (request exceeded CLOUD_FETCH_TIMEOUT_MS),
   "rate-limit" (HTTP 429), "http" (other HTTP status, see .status),
   "network" (fetch itself failed), "too-large", "bad-type". */
function cloudError(code,message){
  const e=new Error(message||("cloud-"+code));
  e.cloudCode=code;
  return e;
}
/* Size + type gate for an upload Blob. Returns null when the blob may
   be uploaded, or a cloudError ("too-large" / "bad-type"). Passport
   Photo Studio additionally re-encodes oversize photos on-device via
   its own upload plan; this is the shared check for simpler callers. */
function cloudValidateUpload(blob){
  if(!blob)return cloudError("bad-type","no file to upload");
  if(blob.size>CLOUD_MAX_UPLOAD)return cloudError("too-large","file exceeds the 5 MB upload limit");
  if(blob.type&&CLOUD_UPLOAD_TYPES.indexOf(blob.type)<0)return cloudError("bad-type","unsupported image type: "+blob.type);
  return null;
}
/*CLOUD-CORE-END*/

/* Lazy loader for the official Turnstile script. It runs ONLY when a
   tool's cloud step is requested — never at app load, never during
   offline editing or export — and the script is never cached into the
   offline pack (it is not in OFFLINE_FILES). A failed or hung load
   clears the cached promise so a later attempt can try again, and
   rejects so the caller can tell the user verification could not
   load — WITHOUT uploading anything. The load cap turns a blocked or
   hung script into that clear error instead of an endless wait. */
let _cloudTsLoad=null;
function cloudLoadTurnstile(){
  if(window.turnstile&&typeof window.turnstile.render==="function")return Promise.resolve(window.turnstile);
  if(_cloudTsLoad)return _cloudTsLoad;
  _cloudTsLoad=new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src=CLOUD_TURNSTILE_SRC;s.async=true;
    const timer=setTimeout(()=>fail(new Error("Turnstile script load timed out")),CLOUD_SCRIPT_TIMEOUT_MS);
    function fail(e){clearTimeout(timer);_cloudTsLoad=null;try{s.remove()}catch(err){}reject(e)}
    s.onload=()=>{
      clearTimeout(timer);
      if(window.turnstile&&typeof window.turnstile.render==="function")resolve(window.turnstile);
      else fail(new Error("Turnstile script loaded without its API"));
    };
    s.onerror=()=>fail(new Error("Turnstile script failed to load"));
    document.head.appendChild(s);
  });
  return _cloudTsLoad;
}

/* One verification session = one widget = one fresh single-use token.
   Usage:
     const session=cloudVerifySession();
     const token=await session.acquire(boxEl, staleFn, cancelHook);
     session.cleanup();
   - boxEl: the element the explicit widget renders into; it is
     unhidden for the check and cleared + hidden again by cleanup().
   - staleFn (optional): polled after the script loads; returning true
     means the operation was superseded, so verification aborts as
     "cancelled" instead of rendering a widget nobody is waiting for.
   - cancelHook (optional): called with the session's cancel function
     whenever a wait becomes cancellable, and with null when the wait
     settles — a tool wires its Cancel button through it (Passport
     Photo Studio stores it as S.verifyReject).
   cancel() rejects a pending acquire() as "cancelled" and cleans up.
   cleanup() removes the widget and hides the box; it is safe to call
   repeatedly and after success, failure or cancellation. */
function cloudVerifySession(){
  const session={
    widgetId:null,
    box:null,
    _cancelWait:null,
    acquire(box,stale,onCancelHook){
      session.box=box;
      return new Promise((resolve,reject)=>{
        let settled=false;
        const finish=(fn,val)=>{
          if(settled)return;settled=true;session._cancelWait=null;
          if(onCancelHook)onCancelHook(null);
          fn(val);
        };
        const armCancel=fn=>{session._cancelWait=fn;if(onCancelHook)onCancelHook(fn)};
        armCancel(()=>finish(reject,cloudError("cancelled")));
        (async()=>{
          let ts;
          try{ts=await cloudLoadTurnstile()}
          catch(e){finish(reject,cloudError("blocked"));return}
          if(settled)return;
          if(stale&&stale()){finish(reject,cloudError("cancelled"));return}
          box.innerHTML="";box.classList.remove("hidden");
          /* A challenge the user walks away from must not hold the
             caller (or a half-open widget) forever. */
          const waitTimer=setTimeout(()=>finish(reject,cloudError("verify-timeout")),CLOUD_VERIFY_WAIT_MS);
          const done=(fn,val)=>{clearTimeout(waitTimer);finish(fn,val)};
          armCancel(()=>{clearTimeout(waitTimer);finish(reject,cloudError("cancelled"))});
          try{
            session.widgetId=ts.render(box,{
              sitekey:CLOUD_TURNSTILE_KEY,
              action:CLOUD_TURNSTILE_ACTION,
              callback:t=>done(resolve,t),
              "expired-callback":()=>done(reject,cloudError("expired")),
              "error-callback":()=>done(reject,cloudError("failed")),
              "timeout-callback":()=>done(reject,cloudError("verify-timeout"))
            });
          }catch(e){clearTimeout(waitTimer);finish(reject,cloudError("failed"))}
        })();
      });
    },
    cancel(){
      if(session._cancelWait){const c=session._cancelWait;session._cancelWait=null;try{c()}catch(e){}}
      session.cleanup();
    },
    cleanup(){
      if(session.widgetId!==null){
        try{if(window.turnstile&&typeof window.turnstile.remove==="function")window.turnstile.remove(session.widgetId)}catch(e){}
        session.widgetId=null;
      }
      if(session.box){session.box.innerHTML="";session.box.classList.add("hidden")}
    }
  };
  return session;
}

/* The background-removal POST. Sends the raw image bytes with their
   Content-Type and the fresh Turnstile token in the X-Turnstile-Token
   header — the exact request shape the Worker has always received.
   - opts.signal: an external AbortSignal (the caller's Cancel button);
     aborting it rejects as "cancelled".
   - A hard timeout (opts.timeoutMs or CLOUD_FETCH_TIMEOUT_MS) rejects
     as "timeout".
   - HTTP 429 rejects as "rate-limit"; any other non-OK status rejects
     as "http" with .status set; a fetch failure rejects as "network".
   Resolves with the response body as an ArrayBuffer; validating what
   those bytes are (e.g. that they sniff as a PNG) stays with the
   caller, whose error wording is tool-specific.
   A failed upload is NEVER retried automatically, and the token is
   the caller's to drop the moment this settles — tokens are
   single-use and are never stored anywhere by this module. */
async function cloudPostImage(opts){
  const ctrl=new AbortController();
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;ctrl.abort()},opts.timeoutMs||CLOUD_FETCH_TIMEOUT_MS);
  const ext=opts.signal||null;
  const onExtAbort=()=>ctrl.abort();
  if(ext){
    if(ext.aborted)ctrl.abort();
    else if(ext.addEventListener)ext.addEventListener("abort",onExtAbort);
  }
  try{
    const res=await fetch(opts.url||CLOUD_BG_API,{
      method:"POST",
      headers:{"Content-Type":opts.type,"X-Turnstile-Token":opts.token},
      body:opts.blob,
      signal:ctrl.signal
    });
    if(res.status===429)throw cloudError("rate-limit","rate limited (HTTP 429)");
    if(!res.ok){const e=cloudError("http","HTTP "+res.status);e.status=res.status;throw e}
    return await res.arrayBuffer();
  }catch(e){
    if(e&&e.cloudCode)throw e;
    if(timedOut)throw cloudError("timeout","request timed out");
    if(ctrl.signal.aborted)throw cloudError("cancelled","request cancelled");
    throw cloudError("network",(e&&e.message)||"network failure");
  }finally{
    clearTimeout(timer);
    if(ext&&ext.removeEventListener)ext.removeEventListener("abort",onExtAbort);
  }
}
