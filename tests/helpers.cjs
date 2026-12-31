const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const core = require('../trip-core.js');

function app(){
  const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
  let script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const end = script.lastIndexOf('  renderAll();\n  connect();');
  if(end < 0) throw new Error('App bootstrap not found');
  script = script.slice(0,end) + `globalThis.api = {compute, defaults, EVENTS,
    state:()=>S, setState:(value)=>{S=value; migrate(); normalize();}}; })();`;
  const element = {addEventListener(){},setAttribute(){}};
  const context = {Intl,Date,Math,Set,Map,TripCore:core,
    location:{search:'',hash:''},window:{addEventListener(){}},
    localStorage:{getItem(){return null;}},createTripSync(options){return {save(){},current(){return options.initial;}};},
    document:{documentElement:element,addEventListener(){},getElementById(){return element;}}};
  vm.createContext(context); vm.runInContext(script,context);
  return context.api;
}
function fixture(){
  return {total:0,start:'2027-01-18',nights:10,rateNow:1000,rateAuto:false,valenSettled:true,
    people:['nico','luca','valen','lucho','julian','santi'].map(id=>({id,name:id[0].toUpperCase()+id.slice(1),nights:Array(10).fill(true)})),
    extras:[],payments:[],settles:[]};
}
module.exports={app,fixture,core};
