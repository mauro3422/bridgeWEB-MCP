import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {BlockList,isIP} from 'node:net';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
// Regression test against the built owner tool. All DNS, HTTP and filesystem accesses below are mocks.
const source={post:await readFile(new URL('../dist/tools/asset-file-tools.js',import.meta.url),'utf8')};
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const previousEast='sdmntpreastus3.oaiusercontent.com'; const italy = 'sdmntpritalynorth.oaiusercontent.com', central='sdmntprcentralus.oaiusercontent.com';
const legacy=['files.oaiusercontent.com','sdmntprbrazilsouth.oaiusercontent.com'];
const onlyPortableAddr='93.184.216.34';
const payload=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]);
const artifact={bytes:payload.length,sha256:digest(payload)};
const target1='/qa-fixture/out1.png', target2='/qa-fixture/out2.png', receipt='/qa-fixture/receipt.json';
const tokenSuffix='?sp=r&se=2099-01-01T00%3A00%3A00Z&sig=fixture-not-a-real-signature';
const approved=(server,pathPart='/synthetic-local-fixture')=>'https://'+server+pathPart+tokenSuffix;
const enoent=()=>Object.assign(new Error('fixture absent'),{code:'ENOENT'});
const eexist=()=>Object.assign(new Error('fixture occupied'),{code:'EEXIST'});
function make(text,{configured=null,dnsAddresses=[{address:onlyPortableAddr,family:4}],statuses=[],failLink=null,initial={}}={}) {
  const reqs=[],dns=[],fileMap=new Map(Object.entries(initial).map(([k,b])=>[k,{bytes:Buffer.from(b)}]));
  const env={NODE_ENV:'test'};
  if(configured!==null) env.BRIDGE_ASSET_FILE_HOSTS=configured;
  const store={
    mkdir:async()=>{},
    open:async(p,flag)=>{
      assert.equal(flag,'wx');
      if(fileMap.has(p))throw eexist();
      const entry={bytes:Buffer.alloc(0)};
      fileMap.set(p,entry);
      return {writeFile:async data=>{entry.bytes=Buffer.concat([entry.bytes,Buffer.from(data)])},close:async()=>{}};
    },
    access:async(p)=>{if(!fileMap.has(p))throw enoent()},
    link:async(a,b)=>{
      if(b===failLink)throw Object.assign(new Error('fixture link failure'),{code:'EIO'});
      if(fileMap.has(b))throw eexist();
      if(!fileMap.has(a))throw enoent();
      fileMap.set(b,fileMap.get(a));
    },
    rm:async p=>{fileMap.delete(p)},
    writeFile:async(p,buf,opts)=>{
      assert.equal(opts.flag,'wx');
      if(fileMap.has(p))throw eexist();
      fileMap.set(p,{bytes:Buffer.from(buf)});
    }
  };
  const shimHttps={request(url,opts,reply){
    assert.equal(opts.method,'GET');assert.equal(opts.headers['accept-encoding'],'identity');
    const action=new EventEmitter();
    action.end=()=>{
      opts.lookup(url.hostname,{all:false,family:4},(err,addr,family)=>{assert.ifError(err);assert.equal(addr,onlyPortableAddr);assert.equal(family,4);});
      reqs.push(url.hostname);
      const status=statuses[reqs.length-1]??200;
      const stream=Readable.from([payload.subarray(0,8),payload.subarray(8)]);
      stream.statusCode=status;
      stream.headers={'content-length':String(payload.length),...(status===302?{location:'https://second-fixture.invalid/'}:{})};
      reply(stream);
    };
    return action;
  }};
  const code=text.slice(text.indexOf('const MAX_FILE ='),text.indexOf('export const assetFileToolModule'))
    .replace(/const hex = z[\s\S]+?(?=const blockedIpv4)/,'')
    .replace('export function assetFileDownloadHosts','function assetFileDownloadHosts');
  const extracted=code;
  const sandbox={Buffer,URL,AbortController,setTimeout,clearTimeout,
    crypto,path,fs:store,process:{env},BlockList,isIP,
    https:shimHttps,http:{request(){assert.fail('HTTP must not be invoked')}},
    dnsLookup:async h=>{dns.push(h);return dnsAddresses},
    resolveToolPath:p=>{assert.match(p,/^\/qa-fixture(?:\/|$)/);return p}
  };
  const m=vm.runInNewContext(extracted+'\n;({checkUrl, assetFileDownloadHosts, importFiles})',sandbox,{timeout:6000});
  return {m,reqs,dns,fileMap};
}
const args=(urls=[approved(italy)],changes={})=>({files:urls.map((download_url,i)=>({download_url,file_id:'file_local_synthetic_'+i,mime_type:'image/png',file_name:'fixture.png'})),
 targets:urls.map((_,i)=>({outputPath:i===0?target1:target2,expectedBytes:artifact.bytes,expectedSha256:artifact.sha256})),
 manifestPath:receipt,overwrite:false,preflightOnly:false,...changes});
const checks=[];
async function inv(label,fn){await fn();checks.push(label)}
async function failNoContact(label,{url,targets,configured,dnsAddresses,match,allowDns=false}){
 await inv(label,async()=>{
    const t=make(source.post,{configured:configured??null,dnsAddresses});
    await assert.rejects(t.m.importFiles(args([url],targets?{targets}:{})),match);
    assert.equal(t.reqs.length,0);assert.equal(t.fileMap.size,0);
    if(!allowDns)assert.equal(t.dns.length,0);
 });
}
await inv('exact default set only',()=>{const c=make(source.post);assert.deepEqual([...c.m.assetFileDownloadHosts()],[...legacy,central,previousEast,italy]);});
await inv('dry-run approves exact path without a GET or write',async()=>{const t=make(source.post);const res=await t.m.importFiles(args(undefined,{preflightOnly:true}));assert(res.policyPassed&&!res.downloadChecked&&!res.integrityVerified);assert.deepEqual(t.dns,[italy]);assert.equal(t.reqs.length+t.fileMap.size,0);});
await inv('exact ItalyNorth downloads staged bytes to one verified target and receipt',async()=>{const t=make(source.post);const m=await t.m.importFiles(args());assert(m.verified&&m.count===1&&m.transport==='chatgpt-authorized-file-parameter');assert.equal(digest(t.fileMap.get(target1).bytes),artifact.sha256);assert.equal(JSON.parse(t.fileMap.get(receipt).bytes).items[0].sha256,artifact.sha256);assert.equal(t.fileMap.size,2);assert.deepEqual(t.reqs,[italy]);});
await inv('Central US and both historical exact names continue to work',async()=>{for(const host of [central,...legacy]){const t=make(source.post);const r=await t.m.importFiles(args([host===central?approved(host):'https://'+host+'/synthetic-fixture']));assert(r.verified);assert.deepEqual(t.reqs,[host]);}});
await failNoContact('explicit configured override does not expand',{url:approved(italy),configured:legacy[0],match:/hostname not allowlisted/});
await failNoContact('unapproved hostname fails closed',{url:approved('example.invalid'),match:/hostname not allowlisted/});
await failNoContact('unlisted regional sibling fails closed',{url:approved('unlisted-region.oaiusercontent.com'),match:/hostname not allowlisted/});
await failNoContact('nonnormal host spelling rejected',{url:approved(italy+'.'),match:/exact HTTPS host/});
await failNoContact('HTTPS only',{url:approved(italy).replace('https:','http:'),match:/Only HTTPS/});
await failNoContact('standard TLS port only',{url:approved(italy).replace(italy,italy+':8443'),match:/Only HTTPS/});
await failNoContact('unsigned link refused even if individually configured',{url:'https://'+italy+'/unsigned-fixture',configured:italy,match:/requires a signed/});
await failNoContact('non-read permission refused',{url:approved(italy).replace('sp=r','sp=w'),match:/requires a signed/});
await failNoContact('ambiguous signature metadata refused',{url:approved(italy)+'&sig=duplicate-fixture',match:/requires a signed/});
await failNoContact('expired capability refused',{url:approved(italy).replace('2099-01-01','2000-01-01'),match:/capability-expired/});
await failNoContact('fragment rejected',{url:approved(italy)+'#fragment',match:/no fragment/});
await failNoContact('missing exact SHA refused',{url:approved(italy),targets:[{outputPath:target1,expectedBytes:artifact.bytes}],match:/integrity-required/});
await failNoContact('Central retains required SHA guard',{url:approved(central),targets:[{outputPath:target1,expectedBytes:artifact.bytes}],match:/integrity-required/});
await failNoContact('missing exact bytes refused',{url:approved(italy),targets:[{outputPath:target1,expectedSha256:artifact.sha256}],match:/integrity-required/});
await failNoContact('non-public DNS result is never used',{url:approved(italy),dnsAddresses:[{address:'127.0.0.1',family:4}],match:/Private \/ invalid DNS/,allowDns:true});
await inv('redirect refused and no second request or output',async()=>{const t=make(source.post,{statuses:[302]});await assert.rejects(t.m.importFiles(args()),/Download rejected: 302/);assert.deepEqual(t.reqs,[italy]);assert.equal(t.fileMap.size,0)});
await inv('hash mismatch rolls back all staged bytes',async()=>{const t=make(source.post);const q=args();q.targets[0].expectedSha256='0'.repeat(64);await assert.rejects(t.m.importFiles(q),/SHA-256 differs/);assert.equal(t.fileMap.size,0);});
await inv('size mismatch rolls back all staged bytes',async()=>{const t=make(source.post);const q=args();q.targets[0].expectedBytes++;await assert.rejects(t.m.importFiles(q),/File length differs/);assert.equal(t.fileMap.size,0);});
await inv('batch preflight failure never initiates GET',async()=>{const t=make(source.post);await assert.rejects(t.m.importFiles(args([approved(italy),approved('example.invalid')])),/hostname not allowlisted/);assert.equal(t.fileMap.size+t.reqs.length,0)});
await inv('late atomic commit error fully rolls back owned targets',async()=>{const keep='/qa-fixture/keep.txt';const t=make(source.post,{initial:{[keep]:'untouched'},failLink:target2});await assert.rejects(t.m.importFiles(args([approved(italy,'/fixture-one'),approved(italy,'/fixture-two')])),/fixture link failure/);assert.deepEqual([...t.fileMap.keys()],[keep]);assert.equal(t.fileMap.get(keep).bytes.toString(),'untouched');});
await inv('existing target untouched and no GET',async()=>{const t=make(source.post,{initial:{[target1]:'before'}});await assert.rejects(t.m.importFiles(args()),/Existing destination/);assert.equal(t.fileMap.get(target1).bytes.toString(),'before');assert.equal(t.reqs.length,0);});
await inv('baseline C rejects exact Italy North before all contact',async()=>{const needle='    "sdmntpritalynorth.oaiusercontent.com",'+(source.post.includes('\r\n')?'\r\n':'\n');assert.equal(source.post.split(needle).length,2);const pre=source.post.replace(needle,'');const t=make(pre);await assert.rejects(t.m.importFiles(args()),/hostname not allowlisted/);assert.equal(t.reqs.length+t.dns.length+t.fileMap.size,0)});
await inv('prior EastUS3 retains signed guard and exact download',async()=>{const t=make(source.post);await assert.rejects(t.m.importFiles(args(['https://'+previousEast+'/fixture'])),/requires a signed/);assert.equal(t.reqs.length+t.dns.length+t.fileMap.size,0);assert((await t.m.importFiles(args([approved(previousEast)]))).verified);assert.deepEqual(t.reqs,[previousEast]);});
await failNoContact('hostname suffix lookalike refused',{url:approved(italy+'.attacker.invalid'),match:/hostname not allowlisted/});
await failNoContact('hostname prefix lookalike refused',{url:approved('fake-'+italy),match:/hostname not allowlisted/});
await failNoContact('another unobserved regional hostname refused',{url:approved('sdmntpritalywest.oaiusercontent.com'),match:/hostname not allowlisted/});
await failNoContact('URL userinfo forbidden even on exact name',{url:approved(italy).replace('https://','https://fixture-user@'),match:/Only HTTPS/});
await failNoContact('mixed public/private DNS rejected without GET',{url:approved(italy),dnsAddresses:[{address:onlyPortableAddr,family:4},{address:'10.0.0.1',family:4}],match:/Private.*invalid DNS/,allowDns:true});
await failNoContact('zero byte count refused',{url:approved(italy),targets:[{outputPath:target1,expectedBytes:0,expectedSha256:artifact.sha256}],match:/integrity-required/});
console.log(JSON.stringify({fixture:'italy-north-exact-host-asset-regression',pass:checks.length,checks,distSha256:digest(source.post),realNetwork:false,realFilesystemWrites:false}));
