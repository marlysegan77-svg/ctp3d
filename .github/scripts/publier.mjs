// Met la galerie a jour : tickets ouverts -> branche « galerie » (index.txt + images/<numero>.jpg)
// Le contenu des tickets vient d'inconnus : il est lu par l'API et verifie, jamais execute.
const API=process.env.GITHUB_API_URL||"https://api.github.com",R="/repos/"+process.env.GITHUB_REPOSITORY,PROPRIO=(process.env.GITHUB_REPOSITORY_OWNER||process.env.GITHUB_REPOSITORY.split("/")[0]).toLowerCase(),VALIDER=process.env.VALIDER==="oui";
const MAX=1000,PAR_JOUR=5,PAR_PERSONNE=30,SIGNALEMENTS=3;
async function api(m,u,b,ok404){const r=await fetch(API+u,{method:m,headers:{authorization:"Bearer "+process.env.GITHUB_TOKEN,accept:"application/vnd.github+json","x-github-api-version":"2022-11-28","user-agent":"ctp3d-galerie"},body:b?JSON.stringify(b):undefined});if(ok404&&(r.status===404||r.status===409))return null;if(!r.ok)throw Error(m+" "+u+" : "+r.status+" "+(await r.text()).slice(0,300));return r.status===204?null:r.json()}
const propre=(s,n)=>[...String(s||"").normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu," ").trim()].slice(0,n).join("");
// une image JPEG simple, au format 3:4, sans aucune donnee cachee
export function jpeg(b){if(b.length<800||b.length>64000||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return "ce n'est pas une image JPEG";let i=2,dim=false;for(;;){if(b[i]!==255||i+4>b.length)return "image abîmée";const m=b[i+1],n=b[i+2]<<8|b[i+3];if(n<2||i+2+n>b.length)return "image abîmée";if(m===0xC0){const h=b[i+5]<<8|b[i+6],w=b[i+7]<<8|b[i+8];if(w<240||w>1080||h>1440||Math.abs(w/h-.75)>.02)return "dimensions refusées";dim=true}else if(m===0xDA)break;else if(m===0xE0){if(b.toString("latin1",i+4,i+8)!=="JFIF"||n!==16)return "données inattendues dans l'image"}else if(m!==0xDB&&m!==0xC4&&m!==0xDD)return "données inattendues dans l'image";i+=2+n}
  if(!dim)return "image abîmée";for(let k=i+2+(b[i+2]<<8|b[i+3]);k<b.length-2;k++)if(b[k]===255){const c=b[k+1];if(c!==0&&!(c>=0xD0&&c<=0xD7))return "données inattendues dans l'image"}return ""}
export function lire(t){t=String(t||"").replace(/\r/g,"");const m=t.match(/^CTP3D 1\nnom: ([^\n]*)\nauteur: ([^\n]*)\n\n```\n([A-Za-z0-9+\/=\n]+)\n```\s*$/);return m&&{nom:propre(m[1],24),auteur:propre(m[2],18),img:Buffer.from(m[3],"base64")}}
async function tickets(){const L=[];for(let p=1;p<=50;p++){const q=await api("GET",R+"/issues?state=open&sort=created&direction=asc&per_page=100&page="+p);L.push(...q.filter(i=>!i.pull_request));if(q.length<100)break}return L}
async function main(){
  const L=await tickets(),ref=await api("GET",R+"/git/ref/heads/galerie",null,true),fichiers=new Map,connus=new Map;let avant={};
  if(ref){const c=await api("GET",R+"/git/commits/"+ref.object.sha),t=await api("GET",R+"/git/trees/"+c.tree.sha+"?recursive=1");for(const f of t.tree)if(f.type==="blob")fichiers.set(f.path,f.sha);
    for(const n of["index.txt","masques.txt"])if(fichiers.has(n)){const x=Buffer.from((await api("GET",R+"/git/blobs/"+fichiers.get(n))).content,"base64").toString("utf8");avant[n]=x;for(const l of x.split("\n")){const c=l.split("\t");if(c.length>=5)connus.set(c[0],{nom:c[1],auteur:c[2],t:+c[3]})}}}
  const visibles=[],masques=[],images=new Map,faits=[],refus=[],compte=new Map;
  for(const i of L){const id=String(i.number),qui=i.user?.login||"",maitre=qui.toLowerCase()===PROPRIO,etiq=(i.labels||[]).map(l=>(l.name||l).toLowerCase()),t=Math.floor(Date.parse(i.created_at)/1000),re=i.reactions||{};let p=connus.get(id);const k=compte.get(qui)||{jour:0,tout:0};
    if(!p){const d=lire(i.body);if(!d){if(/^CTP3D 1\n/.test(String(i.body||"").replace(/\r/g,""))&&/```/.test(i.body))refus.push([i,"le contenu est illisible"]);continue}
      const e=jpeg(d.img);if(e){refus.push([i,e]);continue}if(!maitre&&(k.tout>=PAR_PERSONNE||(Date.now()/1000-t<86400&&k.jour>=PAR_JOUR))){refus.push([i,"tu as déjà beaucoup publié, réessaie demain ou retire une ancienne publication"]);continue}
      if(VALIDER&&!maitre&&!etiq.includes("ok"))continue;const b=await api("POST",R+"/git/blobs",{content:d.img.toString("base64"),encoding:"base64"});p={nom:d.nom||"Sans nom",auteur:d.auteur||qui,t};images.set("images/"+id+".jpg",b.sha);faits.push([i,p])}
    else{const s=fichiers.get("images/"+id+".jpg");if(!s)continue;images.set("images/"+id+".jpg",s)}
    k.tout++;if(Date.now()/1000-t<86400)k.jour++;compte.set(qui,k);
    const l=[id,p.nom,p.auteur,p.t,(re.heart||0)+(re["+1"]||0),qui].join("\t"),cache=etiq.includes("masquer")||((re.confused||0)>=SIGNALEMENTS&&!etiq.includes("ok"));(cache?masques:visibles).push([id,l])}
  visibles.reverse();for(const[id]of visibles.splice(MAX))images.delete("images/"+id+".jpg");
  const sorties={"index.txt":visibles.map(v=>v[1]+"\n").join(""),"masques.txt":masques.map(v=>v[1]+"\n").join("")},ks=[...images.keys()].sort().join(),vieux=[...fichiers.keys()].filter(f=>f.startsWith("images/")).sort().join();
  if(!ref||sorties["index.txt"]!==(avant["index.txt"]||"")||sorties["masques.txt"]!==(avant["masques.txt"]||"")||ks!==vieux){
    // un seul commit, sans passe : une image retiree disparait vraiment de la branche
    const tree=[...images].map(([path,sha])=>({path,mode:"100644",type:"blob",sha}));for(const n in sorties)tree.push({path:n,mode:"100644",type:"blob",content:sorties[n]});
    const a=await api("POST",R+"/git/trees",{tree}),c=await api("POST",R+"/git/commits",{message:"Galerie : "+visibles.length+" personnages",tree:a.sha,parents:[]});
    if(ref)await api("PATCH",R+"/git/refs/heads/galerie",{sha:c.sha,force:true});else await api("POST",R+"/git/refs",{ref:"refs/heads/galerie",sha:c.sha});}
  const brut="https://raw.githubusercontent.com/"+process.env.GITHUB_REPOSITORY+"/galerie/images/",plat=s=>s.replace(/[\\`*_{}\[\]()<>#|@!~&]/g," ").trim();
  for(const[i,p]of faits)await api("PATCH",R+"/issues/"+i.number,{body:"![Personnage]("+brut+i.number+".jpg)\n\n**"+plat(p.nom)+"** est dans la galerie.\n\nRéagis avec ❤️ pour l'aimer, avec 😕 pour le signaler. Fermer ce ticket le retire de la galerie.\n"}).catch(e=>console.log(e.message));
  for(const[i,m]of refus){await api("POST",R+"/issues/"+i.number+"/comments",{body:"Publication refusée : "+m+"."}).catch(e=>console.log(e.message));await api("PATCH",R+"/issues/"+i.number,{state:"closed",state_reason:"not_planned"}).catch(e=>console.log(e.message))}
  console.log(visibles.length+" en galerie, "+faits.length+" nouvelles, "+refus.length+" refusées, "+masques.length+" masquées")}
if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop()))await main();
