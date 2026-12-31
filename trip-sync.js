/* Firebase REST synchronization, with a durable local queue and conditional writes. */
(function(root){
  'use strict';
  root.createTripSync = function(options){
    var C = root.TripCore, key = options.key, queueKey = key + '-pending';
    var observed = C.clone(options.initial), base = C.clone(observed), dirty = false;
    var busy = false, applying = false, timer, stream, started = false, deferred = null;
    var storageOK = true, displayed = C.clone(options.initial);
    try {
      var pending = JSON.parse(localStorage.getItem(queueKey) || 'null');
      if(pending && pending.base && pending.state){
        base = pending.base; observed = pending.state; dirty = true;
      }
    } catch(e){ storageOK = false; }
    function status(text, kind){ options.status(text, kind || ''); }
    function persist(){
      try {
        // The queue is the recovery source; write it before the convenience cache.
        if(dirty) localStorage.setItem(queueKey,JSON.stringify({base:base,state:observed}));
        else localStorage.removeItem(queueKey);
        localStorage.setItem(key,JSON.stringify(observed));
        storageOK = true;
      } catch(e){ storageOK = false; status('No se puede guardar en este dispositivo. No cierres la página hasta sincronizar.', 'error'); }
    }
    function deliver(state){
      if(options.typing()){ deferred = C.clone(state); return; }
      deferred = null;
      if(C.canon(displayed) === C.canon(state)) return;
      displayed = C.clone(state); applying = true;
      try { options.apply(C.clone(state)); } finally { applying = false; }
    }
    function schedule(delay){ clearTimeout(timer); if(started) timer = setTimeout(flush,delay || 400); }
    function save(state){
      if(applying) return;
      if(C.canon(state) === C.canon(observed)) return;
      // A remote update may be waiting while the user edits an input.
      var visible = C.clone(state), wasDeferred = !!deferred;
      if(wasDeferred) state = C.merge(displayed,state,observed);
      displayed = visible;
      observed = C.clone(state); dirty = C.canon(base) !== C.canon(observed);
      if(wasDeferred) deferred = C.clone(observed);
      persist();
      if(dirty){ status(storageOK ? 'Guardado en este dispositivo · pendiente de compartir.' : 'Pendiente de compartir · no cierres la página.', 'pending'); schedule(); }
    }
    async function request(init){
      var controller = new AbortController(), timeout = setTimeout(function(){ controller.abort(); },15000);
      try {
        return await fetch(options.url,Object.assign({cache:'no-store',signal:controller.signal},init));
      } finally { clearTimeout(timeout); }
    }
    function valid(state){ return state === null || (state && Array.isArray(state.people)); }
    async function flush(){
      if(busy || !started) return;
      busy = true;
      try {
        for(var attempt=0;attempt<5;attempt++){
          var response = await request({headers:{'X-Firebase-ETag':'true'}});
          if(!response.ok) throw new Error('HTTP ' + response.status);
          var remote = await response.json();
          if(!valid(remote)) throw new Error('Datos compartidos no válidos');
          if(!dirty){
            if(remote){ base = C.clone(remote); observed = C.clone(remote); persist(); deliver(remote); }
            status(remote ? 'Todo actualizado con el grupo.' : 'Conectado · todavía no hay datos compartidos.', 'ok');
            break;
          }
          var etag = response.headers.get('ETag');
          if(!etag) throw new Error('No se pudo comprobar la versión compartida');
          var sent = C.clone(observed), merged = remote ? C.merge(base,sent,remote) : sent;
          status('Compartiendo cambios…','pending');
          var written = await request({method:'PUT',headers:{'Content-Type':'application/json','if-match':etag},body:JSON.stringify(merged)});
          if(written.status === 412) continue;
          if(!written.ok) throw new Error('HTTP ' + written.status);
          observed = C.merge(sent,observed,merged); base = C.clone(merged);
          dirty = C.canon(base) !== C.canon(observed);
          persist(); deliver(observed);
          status(dirty ? 'Hay cambios pendientes de compartir.' : 'Guardado y compartido con el grupo.',dirty ? 'pending' : 'ok');
          break;
        }
        if(dirty) schedule(1500);
      } catch(e){
        status(dirty ? (storageOK ? 'Sin sincronizar. Guardado acá; se reintentará al conectar.' : 'Sin sincronizar ni copia local. No cierres esta página.') : 'No se pudo conectar. Estás viendo la copia de este dispositivo.', 'error');
        schedule(5000);
      } finally { busy = false; }
    }
    function start(){
      started = true;
      if(dirty) deliver(observed);
      status('Conectando con las cuentas del grupo…');
      flush();
      if(root.EventSource){
        stream = new EventSource(options.url);
        // Read the latest complete state; never apply an older SSE payload over a write.
        stream.addEventListener('put',function(){ schedule(100); });
        stream.addEventListener('patch',function(){ schedule(100); });
        stream.addEventListener('error',function(){ schedule(3000); });
      }
      setInterval(function(){ if(!document.hidden) flush(); },15000);
    }
    document.addEventListener('focusout',function(){ setTimeout(function(){
      if(deferred && !options.typing()) deliver(observed);
    },0); });
    root.addEventListener('online',flush);
    root.addEventListener('offline',function(){ status(storageOK ? 'Sin conexión · los cambios quedan en este dispositivo hasta reconectar.' : 'Sin conexión ni copia local. No cierres esta página.','pending'); });
    document.addEventListener('visibilitychange',function(){ if(!document.hidden) flush(); });
    root.addEventListener('pagehide',persist);
    return {save:save,start:start,retry:flush,current:function(){ return C.clone(observed); }};
  };
})(window);
