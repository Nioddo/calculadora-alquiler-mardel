/* Shared, dependency-free helpers. Works on GitHub Pages and in Node tests. */
(function(root){
  'use strict';
  function clone(value){ return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
  function canon(value){
    if(Array.isArray(value)) return '[' + value.map(canon).join(',') + ']';
    if(value && typeof value === 'object') return '{' + Object.keys(value).sort().filter(function(k){
      return value[k] != null && !(Array.isArray(value[k]) && !value[k].length);
    }).map(function(k){ return JSON.stringify(k) + ':' + canon(value[k]); }).join(',') + '}';
    return JSON.stringify(value);
  }
  // Reapply only this device's changes to the latest shared state.
  // Record IDs preserve simultaneous additions and prevent deleted rows returning.
  function merge(base, local, remote, key){
    if(canon(base) === canon(local)) return clone(remote);
    if(['people','payments','extras','settles'].indexOf(key) >= 0){
      var b = base || [], l = local || [], r = remote || [];
      var bm = new Map(b.map(function(x){ return [x.id,x]; }));
      var lm = new Map(l.map(function(x){ return [x.id,x]; }));
      var result = r.filter(function(x){ return !bm.has(x.id) || lm.has(x.id); }).map(function(x){
        return lm.has(x.id) ? merge(bm.get(x.id) || {}, lm.get(x.id), x) : clone(x);
      });
      l.forEach(function(x){ if(!bm.has(x.id) && !result.some(function(y){ return y.id === x.id; })) result.push(clone(x)); });
      return result;
    }
    if(local && typeof local === 'object' && !Array.isArray(local)){
      var out = clone(remote) || {};
      Object.keys(Object.assign({},base,local)).forEach(function(k){
        if(canon((base || {})[k]) !== canon(local[k])){
          if(local[k] === undefined) delete out[k];
          else out[k] = merge((base || {})[k],local[k],out[k],k);
        }
      });
      return out;
    }
    return clone(local);
  }
  // Largest remainder, in cents: the shares always add up to the entered total.
  function split(amount, weights){
    var cents = Math.round(Number(amount) * 100), total = weights.reduce(function(a,b){ return a + b; },0);
    if(!total) return weights.map(function(){ return 0; });
    var exact = weights.map(function(w){ return cents * w / total; });
    var shares = exact.map(Math.floor), rest = cents - shares.reduce(function(a,b){ return a+b; },0);
    exact.map(function(x,i){ return {i:i, fraction:x-shares[i]}; }).sort(function(a,b){ return b.fraction-a.fraction || a.i-b.i; }).slice(0,rest).forEach(function(x){ shares[x.i]++; });
    return shares.map(function(x){ return x/100; });
  }
  var api = {clone:clone, canon:canon, merge:merge, split:split};
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TripCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
