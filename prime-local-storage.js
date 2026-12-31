/* PRIME CBT shared browser cache.
 * IndexedDB is a performance/offline cache only; the server remains authoritative.
 * Never cache authentication tokens, payments, entitlements, exam submissions or private messages.
 */
(function (root) {
  "use strict";
  if (!root || root.PrimeLocalStore) return;
  var DB_NAME = "prime-cbt-browser-cache-v1", DB_VERSION = 1, STORE = "entries";
  var DEFAULT_TTL = 15 * 60 * 1000, MAX_TTL = 24 * 60 * 60 * 1000;
  var MAX_RECORD_BYTES = 2 * 1024 * 1024, MAX_ENTRIES = 250, dbPromise = null, memory = new Map();
  var allowedNamespaces = new Set(["catalog","courses","topics","question-bank","materials-index","dashboard-summary","public-announcements","learning-reference"]);
  var safePreferenceKeys = new Set(["theme","sound","reduced-motion","last-opened-tab"]);
  function cleanPart(value) { return String(value == null ? "" : value).trim().replace(/[^a-zA-Z0-9._:-]/g, "").slice(0,180); }
  function cacheKey(namespace,userId,key) { return [cleanPart(namespace),cleanPart(userId || "public"),cleanPart(key)].join("|"); }
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function(resolve,reject) {
      if (!root.indexedDB) { reject(new Error("IndexedDB is unavailable")); return; }
      var request = root.indexedDB.open(DB_NAME,DB_VERSION);
      request.onupgradeneeded = function() { var db=request.result; if(!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE,{keyPath:"id"}); };
      request.onsuccess = function() { var db=request.result; db.onversionchange=function(){db.close();dbPromise=null;}; resolve(db); };
      request.onerror = function() { dbPromise=null; reject(request.error || new Error("Could not open local cache")); };
      request.onblocked = function() { dbPromise=null; reject(new Error("Local cache upgrade is blocked by another tab")); };
    });
    return dbPromise;
  }
  function transact(mode,action) {
    return openDb().then(function(db) { return new Promise(function(resolve,reject) {
      var tx=db.transaction(STORE,mode),result;
      try { result=action(tx.objectStore(STORE)); } catch(error) { reject(error); return; }
      tx.oncomplete=function(){resolve(result && typeof result === "object" && "result" in result ? result.result : result);};
      tx.onerror=function(){reject(tx.error || new Error("Local cache transaction failed"));};
      tx.onabort=function(){reject(tx.error || new Error("Local cache transaction aborted"));};
    });});
  }
  function validate(namespace,value,ttl) {
    if(!allowedNamespaces.has(namespace)) throw new Error("This data category is not approved for browser caching.");
    if(value===undefined) throw new Error("A cache value is required.");
    var size; try { size=new Blob([JSON.stringify(value)]).size; } catch(_) { throw new Error("This value cannot be stored in the local cache."); }
    if(size>MAX_RECORD_BYTES) throw new Error("Cache entry is too large.");
    return Math.min(MAX_TTL,Math.max(1000,Number(ttl)||DEFAULT_TTL));
  }
  function get(namespace,key,options) {
    options=options||{}; if(!allowedNamespaces.has(namespace)) return Promise.resolve(null);
    var id=cacheKey(namespace,options.userId,key);
    return transact("readonly",function(store){return store.get(id);}).then(function(entry) {
      if(!entry || entry.expiresAt<=Date.now()) { if(entry) remove(namespace,key,options).catch(function(){}); return null; }
      return entry.value;
    }).catch(function(){var entry=memory.get(id);return entry && entry.expiresAt>Date.now()?entry.value:null;});
  }
  function set(namespace,key,value,options) {
    options=options||{}; var ttl=validate(namespace,value,options.ttlMs),id=cacheKey(namespace,options.userId,key);
    var entry={id:id,namespace:namespace,userId:cleanPart(options.userId||"public"),value:value,updatedAt:Date.now(),expiresAt:Date.now()+ttl};
    memory.set(id,entry);
    return transact("readwrite",function(store){return store.put(entry);}).then(function(){return cleanup().then(function(){return true;});}).catch(function(){return false;});
  }
  function remove(namespace,key,options) {
    options=options||{}; var id=cacheKey(namespace,options.userId,key); memory.delete(id);
    return transact("readwrite",function(store){return store.delete(id);}).then(function(){return true;}).catch(function(){return false;});
  }
  function clearUser(userId) {
    var uid=cleanPart(userId); if(!uid || uid==="public") return Promise.resolve(false);
    Array.from(memory.keys()).forEach(function(key){var entry=memory.get(key);if(entry && entry.userId===uid) memory.delete(key);});
    return transact("readwrite",function(store) {
      var request=store.openCursor(); request.onsuccess=function(){var cursor=request.result;if(!cursor)return;if(cursor.value.userId===uid)cursor.delete();cursor.continue();}; return true;
    }).then(function(){return true;}).catch(function(){return false;});
  }
  function getOrFetch(namespace,key,fetcher,options) {
    if(typeof fetcher!=="function") return Promise.reject(new Error("A data loader is required."));
    return get(namespace,key,options).then(function(cached){if(cached!==null)return {value:cached,cached:true};return Promise.resolve().then(fetcher).then(function(value){return set(namespace,key,value,options).then(function(){return {value:value,cached:false};});});});
  }
  function setPreference(key,value) {
    if(!safePreferenceKeys.has(key)) return false;
    try { root.localStorage.setItem("prime-cbt-pref:"+key,String(value).slice(0,100)); return true; } catch(_) { return false; }
  }
  function getPreference(key,fallback) {
    if(!safePreferenceKeys.has(key)) return fallback;
    try { var value=root.localStorage.getItem("prime-cbt-pref:"+key); return value==null?fallback:value; } catch(_) { return fallback; }
  }
  function cleanup() {
    return transact("readwrite",function(store) {
      var request=store.getAll();
      request.onsuccess=function() {
        var entries=request.result || [], now=Date.now();
        entries.sort(function(a,b){return (a.updatedAt||0)-(b.updatedAt||0);});
        var live=entries.filter(function(entry){return entry && entry.expiresAt>now;});
        var removeCount=Math.max(0,live.length-MAX_ENTRIES);
        entries.forEach(function(entry,index) {
          if(!entry || entry.expiresAt<=now || (live.indexOf(entry)>=0 && live.indexOf(entry)<removeCount)) store.delete(entry.id);
        });
      };
      return true;
    }).catch(function(){return false;});
  }
  function estimate() {
    if(!root.navigator || !root.navigator.storage || !root.navigator.storage.estimate) return Promise.resolve(null);
    return root.navigator.storage.estimate().then(function(value){return {usage:Number(value.usage)||0,quota:Number(value.quota)||0};}).catch(function(){return null;});
  }
  if(root.navigator && root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist().catch(function(){});
  root.PrimeLocalStore=Object.freeze({get:get,set:set,remove:remove,clearUser:clearUser,getOrFetch:getOrFetch,cleanup:cleanup,estimate:estimate,setPreference:setPreference,getPreference:getPreference,isCacheableNamespace:function(name){return allowedNamespaces.has(name);}});
  if(root.addEventListener) root.addEventListener("online",cleanup);
  cleanup().catch(function(){});
})(typeof window!=="undefined"?window:null);
