/**
 * [P2] Générateur de « Killer Section » Custom Code : micro-application interactive métier
 * hyper-personnalisée avec les vraies données de l'entité (horaires, téléphone, courriel,
 * adresse, patrimoine, services) et les couleurs exactes WCAG de l'app.
 *
 * Règles Studio GoodBarber respectées dès la génération :
 *  - Racine obligatoire `<div id="gb-microapp-root" class="gb-microapp-root">` dans index.html
 *  - HTML fragment propre sans `<script>` inline, JS autonome sans dépendance externe
 */
import type { AccessiblePalette } from "@/schemas/blueprint";
import type { BusinessCategory } from "@/lib/synthesis/profiles";

export interface CustomCodeBundle {
  title: string;
  purpose: string;
  html: string;
  css: string;
  js: string;
}

export interface StudioEntityContext {
  phone?: string;
  email?: string;
  address?: string;
  openingHours?: string[];
  officialUrl?: string;
  mayorName?: string;
  officialLabels?: string[];
  landmarks?: Array<{ name: string; category?: string }>;
  events?: Array<{ title: string; date?: string }>;
  services?: Array<{ title: string; summary?: string }>;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const wrapRoot = (inner: string) => `<div id="gb-microapp-root" class="gb-microapp-root">\n${inner}\n</div>`;

function baseCss(p: AccessiblePalette, fontBody: string): string {
  return `:root{--primary:${p.primary};--on-primary:${p.textOnPrimary};--bg:${p.background};--surface:${p.surface};--text:${p.textPrimary};--muted:${p.textSecondary};--accent:${p.accent}}
*{box-sizing:border-box}
body{margin:0;font-family:"${fontBody}",system-ui,sans-serif;background:var(--bg);color:var(--text);line-height:1.45}
.wrap{max-width:600px;margin:0 auto;padding:16px}
h1{font-size:21px;margin:2px 0 4px;line-height:1.2}
h2{font-size:16px;margin:0 0 8px}
p.lead{color:var(--muted);margin:0 0 14px;font-size:14px}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:14px}
.tab{min-height:42px;border:1.5px solid color-mix(in srgb,var(--primary) 30%,transparent);border-radius:12px;background:var(--surface);color:var(--text);font-size:13px;font-weight:700;cursor:pointer;padding:6px 4px;margin:0}
.tab[aria-selected="true"]{background:var(--primary);color:var(--on-primary);border-color:var(--primary)}
.panel{display:none}
.panel.active{display:block}
.card{background:var(--surface);border-radius:16px;padding:15px;margin-bottom:12px;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--text)}
.badge.open{background:#E3F7EC;color:#0E6235}
.badge.closed{background:#FDECEC;color:#8E1D1D}
.actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:10px}
.btn-link{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 12px;border-radius:12px;background:var(--primary);color:var(--on-primary);text-decoration:none;font-weight:700;font-size:14px;text-align:center}
.btn-link.alt{background:var(--bg);color:var(--text);border:1.5px solid color-mix(in srgb,var(--primary) 35%,transparent)}
label{display:block;font-weight:600;font-size:13.5px;margin:8px 0 5px}
input,select,textarea{width:100%;min-height:42px;font-size:15px;padding:9px 12px;border-radius:12px;border:1.5px solid color-mix(in srgb,var(--text) 22%,transparent);background:var(--bg);color:var(--text);font-family:inherit}
textarea{min-height:76px;resize:vertical}
button.primary{min-height:46px;width:100%;border:0;border-radius:999px;background:var(--primary);color:var(--on-primary);font-size:15px;font-weight:700;cursor:pointer;margin-top:10px}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.result{font-size:16px;font-weight:700;margin-top:12px}
.chips{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}
.chip{border:1.5px solid var(--primary);color:var(--text);background:transparent;border-radius:999px;padding:7px 12px;min-height:36px;width:auto;margin:0;font-size:13px;font-weight:600;cursor:pointer}
.chip[aria-pressed="true"]{background:var(--primary);color:var(--on-primary)}
.bin{display:flex;gap:10px;align-items:center;padding:10px;border-radius:12px;background:var(--bg);margin-top:8px}
.dot{width:24px;height:24px;border-radius:50%;flex:none}
.list{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:6px;font-size:13.5px}
.list li{padding:8px 10px;border-radius:10px;background:var(--bg)}
.emerg{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:8px}
.emerg a{display:flex;justify-content:space-between;padding:8px 10px;border-radius:10px;background:var(--bg);color:var(--text);text-decoration:none;font-size:13px;font-weight:700}`;
}

function municipalityCitizenHub(city: string, ctx: StudioEntityContext): Pick<CustomCodeBundle, "html" | "js"> {
  const hours = ctx.openingHours?.length ? ctx.openingHours : ["Horaires à confirmer auprès de l'accueil"];
  const phone = ctx.phone;
  const email = ctx.email;
  const address = ctx.address;
  const mayor = ctx.mayorName;
  const landmarks = (ctx.landmarks ?? []).slice(0, 6);

  return {
    html: wrapRoot(`<main class="wrap">
  <h1>Espace Citoyen — ${esc(city)}</h1>
  <p class="lead">Mairie en direct, guide du tri sélectif et signalement citoyen.</p>
  <div class="tabs" role="tablist">
    <button type="button" class="tab" role="tab" data-tab="live" aria-selected="true">Mairie</button>
    <button type="button" class="tab" role="tab" data-tab="tri" aria-selected="false">Guide du tri</button>
    <button type="button" class="tab" role="tab" data-tab="report" aria-selected="false">Signaler</button>
  </div>

  <section id="panel-live" class="panel active" role="tabpanel">
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2 style="margin:0">Accueil de la mairie</h2>
        <span id="open-status" class="badge">Horaires</span>
      </div>
      ${mayor ? `<p class="lead" style="margin-top:6px">Maire : <strong>${esc(mayor)}</strong></p>` : ""}
      ${address ? `<p style="margin:8px 0 4px;font-size:14px">📍 ${esc(address)}</p>` : ""}
      <ul class="list">${hours.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
      <div class="actions">
        ${phone ? `<a class="btn-link" href="tel:${esc(phone.replace(/\s+/g, ""))}">📞 Appeler (${esc(phone)})</a>` : ""}
        ${email ? `<a class="btn-link alt" href="mailto:${esc(email)}">✉️ Écrire à la mairie</a>` : ""}
      </div>
    </div>
    ${landmarks.length ? `<div class="card"><h2>Lieux incontournables (${landmarks.length})</h2><ul class="list">${landmarks.map((l) => `<li><strong>${esc(l.name)}</strong>${l.category ? ` · ${esc(l.category)}` : ""}</li>`).join("")}</ul></div>` : ""}
    <div class="card">
      <h2>Numéros d'urgence</h2>
      <div class="emerg">
        <a href="tel:15"><span>SAMU</span><span>15</span></a>
        <a href="tel:17"><span>Police / Gendarmerie</span><span>17</span></a>
        <a href="tel:18"><span>Pompiers</span><span>18</span></a>
        <a href="tel:112"><span>Urgence Europe</span><span>112</span></a>
      </div>
    </div>
  </section>

  <section id="panel-tri" class="panel" role="tabpanel">
    <div class="card">
      <label for="q">Rechercher un déchet</label>
      <input id="q" type="search" placeholder="ex : pot de yaourt, carton, pile, verre…" autocomplete="off" />
      <div id="out" class="result" role="status" aria-live="polite"></div>
    </div>
    <div class="card">
      <h2>Exemples fréquents</h2>
      <div class="chips" id="chips"></div>
    </div>
  </section>

  <section id="panel-report" class="panel" role="tabpanel">
    <div class="card">
      <h2>Signalement citoyen express</h2>
      <label for="rep-cat">Catégorie</label>
      <select id="rep-cat">
        <option value="Voirie / chaussée">Voirie / chaussée</option>
        <option value="Éclairage public">Éclairage public</option>
        <option value="Propreté / déchets">Propreté / déchets</option>
        <option value="Espaces verts">Espaces verts</option>
        <option value="Sécurité / signalisation">Sécurité / signalisation</option>
      </select>
      <label for="rep-loc">Rue ou quartier</label>
      <input id="rep-loc" type="text" placeholder="Ex. Cours Paoli, devant le n°12" />
      <label for="rep-msg">Précisions</label>
      <textarea id="rep-msg" placeholder="Décrivez brièvement le problème constaté…"></textarea>
      <button id="rep-send" type="button" class="primary">Préparer le signalement</button>
      <div id="rep-out" class="result" role="status" aria-live="polite"></div>
    </div>
  </section>
</main>`),
    js: `(function(){
var EMAIL=${JSON.stringify(email ?? "")};
var CITY=${JSON.stringify(city)};
var HOURS=${JSON.stringify(hours)};
var tabs=document.querySelectorAll(".tab");
tabs.forEach(function(btn){
  btn.addEventListener("click",function(){
    var id=btn.getAttribute("data-tab");
    tabs.forEach(function(b){b.setAttribute("aria-selected",b===btn?"true":"false")});
    document.querySelectorAll(".panel").forEach(function(p){p.classList.toggle("active",p.id==="panel-"+id)});
  });
});
var statusEl=document.getElementById("open-status");
if(statusEl){
  var now=new Date(),day=now.getDay(),mins=now.getHours()*60+now.getMinutes();
  var isWeekday=day>=1&&day<=5;
  var hasHours=HOURS.join(" ").match(/(\\d{1,2})h(\\d{2})[^\\d]+(\\d{1,2})h(\\d{2})/);
  if(day===0||day===6){statusEl.textContent="Fermé aujourd'hui";statusEl.className="badge closed";}
  else if(isWeekday&&hasHours&&mins>=8*60+30&&mins<=17*60+30){statusEl.textContent="Ouvert selon horaires";statusEl.className="badge open";}
  else{statusEl.textContent="Consultez les horaires";statusEl.className="badge";}
}
var BINS={jaune:{label:"Bac jaune (emballages & papiers)",color:"#F2C230"},verre:{label:"Colonne à verre",color:"#2E8B57"},ordures:{label:"Ordures ménagères",color:"#5B5B5B"},biodechets:{label:"Biodéchets / compost",color:"#8B5A2B"},dechetterie:{label:"Déchetterie",color:"#1F4E8C"}};
var RULES=[["bouteille plastique","jaune"],["flacon","jaune"],["pot de yaourt","jaune"],["carton","jaune"],["journal","jaune"],["magazine","jaune"],["canette","jaune"],["conserve","jaune"],["brique de lait","jaune"],["barquette","jaune"],["aerosol","jaune"],["bouteille en verre","verre"],["bocal","verre"],["pot de confiture","verre"],["flacon parfum","verre"],["epluchure","biodechets"],["marc de cafe","biodechets"],["restes de repas","biodechets"],["feuilles mortes","biodechets"],["couche","ordures"],["mouchoir","ordures"],["vaisselle cassee","ordures"],["litiere","ordures"],["pile","dechetterie"],["batterie","dechetterie"],["ampoule","dechetterie"],["electromenager","dechetterie"],["meuble","dechetterie"],["peinture","dechetterie"],["huile moteur","dechetterie"],["gravats","dechetterie"]];
var q=document.getElementById("q"),out=document.getElementById("out"),chips=document.getElementById("chips");
function norm(s){return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")}
function show(binKey,name){var b=BINS[binKey];out.innerHTML='<div class="bin"><span class="dot" style="background:'+b.color+'"></span><span><strong>'+name+'</strong> → '+b.label+'</span></div>'}
function search(v){var n=norm(v.trim());if(n.length<2){out.textContent="";return}var hit=RULES.find(function(r){return norm(r[0]).indexOf(n)>=0||n.indexOf(norm(r[0]))>=0});if(hit)show(hit[1],hit[0]);else out.textContent="Pas trouvé : en cas de doute, ordures ménagères ou déchetterie."}
q.addEventListener("input",function(){search(q.value)});
RULES.slice(0,10).forEach(function(r){var c=document.createElement("button");c.className="chip";c.type="button";c.textContent=r[0];c.setAttribute("aria-pressed","false");c.onclick=function(){q.value=r[0];search(r[0])};chips.appendChild(c)});
var repBtn=document.getElementById("rep-send"),repOut=document.getElementById("rep-out");
if(repBtn){
  repBtn.addEventListener("click",function(){
    var cat=document.getElementById("rep-cat").value,loc=document.getElementById("rep-loc").value.trim(),msg=document.getElementById("rep-msg").value.trim();
    if(!loc||!msg){repOut.textContent="Indiquez le lieu et une brève description.";return}
    var summary="["+cat+"] "+loc+" — "+msg;
    if(EMAIL){
      var mailto="mailto:"+encodeURIComponent(EMAIL)+"?subject="+encodeURIComponent("Signalement citoyen ("+CITY+") : "+cat)+"&body="+encodeURIComponent("Lieu : "+loc+"\\nCatégorie : "+cat+"\\n\\nDescription :\\n"+msg);
      repOut.innerHTML='<a class="btn-link" href="'+mailto+'">Envoyer par email à la mairie</a>';
    }else{
      repOut.textContent="Signalement enregistré localement : "+summary;
    }
  });
}
})();`,
  };
}

function portionsCalculator(name: string, ctx: StudioEntityContext): Pick<CustomCodeBundle, "html" | "js"> {
  const phone = ctx.phone;
  const hours = ctx.openingHours ?? [];
  return {
    html: wrapRoot(`<main class="wrap">
  <h1>Assistant Table & Réception — ${esc(name)}</h1>
  <p class="lead">Estimez les quantités pour votre repas de groupe et contactez-nous en 1 tap.</p>
  <div class="card">
    <label for="guests">Nombre d'invités</label>
    <input id="guests" type="number" inputmode="numeric" min="1" value="10" />
    <label for="appetite">Formule</label>
    <select id="appetite"><option value="0.8">Cocktail / Apéritif</option><option value="1" selected>Repas complet</option><option value="1.3">Menu gourmand</option></select>
    <button id="go" type="button" class="primary">Calculer les quantités</button>
    <div id="out" class="result" role="status" aria-live="polite"></div>
  </div>
  ${(phone || hours.length) ? `<div class="card"><h2>Infos pratiques</h2>${hours.length ? `<ul class="list">${hours.slice(0, 4).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}${phone ? `<div class="actions"><a class="btn-link" href="tel:${esc(phone.replace(/\s+/g, ""))}">📞 Appeler (${esc(phone)})</a></div>` : ""}</div>` : ""}
</main>`),
    js: `(function(){
var g=document.getElementById("guests"),a=document.getElementById("appetite"),out=document.getElementById("out");
function calc(){var n=Math.max(1,parseInt(g.value||"1",10)),k=parseFloat(a.value);var pieces=Math.ceil(n*6*k),bread=Math.ceil(n*0.15*k*10)/10,desserts=Math.ceil(n*1.2*k);
out.innerHTML="≈ "+pieces+" pièces salées<br>≈ "+bread+" kg de pain<br>≈ "+desserts+" parts de dessert";}
document.getElementById("go").addEventListener("click",calc);calc();
})();`,
  };
}

function cotisationCalculator(name: string, ctx: StudioEntityContext): Pick<CustomCodeBundle, "html" | "js"> {
  const events = (ctx.events ?? []).slice(0, 4);
  return {
    html: wrapRoot(`<main class="wrap">
  <h1>Espace Adhérent — ${esc(name)}</h1>
  <p class="lead">Estimez votre cotisation et consultez les prochains rendez-vous.</p>
  <div class="card">
    <label for="cat">Catégorie d'adhésion</label>
    <select id="cat"><option value="90">Enfant (- 12 ans)</option><option value="120">Jeune (12–17 ans)</option><option value="160" selected>Adulte</option><option value="60">Loisir / Bénévole</option></select>
    <label for="fam">Membres du foyer déjà inscrits</label>
    <input id="fam" type="number" inputmode="numeric" min="0" value="0" />
    <button id="go" type="button" class="primary">Estimer la cotisation</button>
    <div id="out" class="result" role="status" aria-live="polite"></div>
  </div>
  ${events.length ? `<div class="card"><h2>Prochains rendez-vous</h2><ul class="list">${events.map((e) => `<li><strong>${esc(e.title)}</strong>${e.date ? ` · ${esc(e.date.slice(0, 10))}` : ""}</li>`).join("")}</ul></div>` : ""}
</main>`),
    js: `(function(){
var c=document.getElementById("cat"),f=document.getElementById("fam"),out=document.getElementById("out");
function calc(){var base=parseInt(c.value,10),n=Math.max(0,parseInt(f.value||"0",10));var r=Math.min(0.3,n*0.1);var total=Math.round(base*(1-r));out.textContent="≈ "+total+" € / saison"+(r?" (−"+Math.round(r*100)+" % famille)":"")}
document.getElementById("go").addEventListener("click",calc);calc();
})();`,
  };
}

function artisanProjectAssistant(name: string, city: string | undefined, ctx: StudioEntityContext): Pick<CustomCodeBundle, "html" | "js"> {
  const services = (ctx.services ?? []).filter((s) => s.title && !/qualifications|présentation/i.test(s.title)).slice(0, 6);
  const serviceOptions = services.length ? services.map((s) => s.title) : ["Installation neuve", "Rénovation", "Entretien & dépannage"];
  const phone = ctx.phone;
  const email = ctx.email;
  const address = ctx.address;
  const labels = ctx.officialLabels ?? [];

  return {
    html: wrapRoot(`<main class="wrap">
  <h1>Préparateur de devis — ${esc(name)}</h1>
  <p class="lead">Décrivez votre besoin${city ? ` sur le secteur de ${esc(city)}` : ""} pour obtenir une réponse rapide.</p>
  <div class="card">
    <label for="srv">Prestation souhaitée</label>
    <select id="srv">${serviceOptions.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}</select>
    <label>Type de projet</label>
    <div class="chips" id="kind-chips">
      <button type="button" class="chip" data-kind="Installation neuve" aria-pressed="true">Installation neuve</button>
      <button type="button" class="chip" data-kind="Rénovation" aria-pressed="false">Rénovation</button>
      <button type="button" class="chip" data-kind="Entretien / mise aux normes" aria-pressed="false">Entretien / normes</button>
      <button type="button" class="chip" data-kind="Dépannage urgent" aria-pressed="false">Dépannage</button>
    </div>
    <label for="city-in">Commune du chantier & précisions</label>
    <textarea id="city-in" placeholder="Ex. ${esc(city ?? "Votre commune")}, surface, équipement existant, délai souhaité…"></textarea>
    <button id="prep-btn" type="button" class="primary">Préparer ma demande de devis</button>
    <div id="prep-out" class="result" role="status" aria-live="polite"></div>
  </div>
  ${(phone || email || address || labels.length) ? `<div class="card"><h2>Contact direct & garanties</h2>${labels.length ? `<p class="lead" style="margin-bottom:8px">Certifications officielles : <strong>${esc(labels.join(" · "))}</strong></p>` : ""}${address ? `<p style="margin:0 0 8px;font-size:13.5px">📍 ${esc(address)}</p>` : ""}<div class="actions">${phone ? `<a class="btn-link" href="tel:${esc(phone.replace(/\s+/g, ""))}">📞 Appeler (${esc(phone)})</a>` : ""}${email ? `<a class="btn-link alt" href="mailto:${esc(email)}">✉️ Envoyer un email</a>` : ""}</div></div>` : ""}
</main>`),
    js: `(function(){
var EMAIL=${JSON.stringify(email ?? "")};
var PHONE=${JSON.stringify(phone ?? "")};
var NAME=${JSON.stringify(name)};
var kind="Installation neuve";
var chips=document.querySelectorAll("#kind-chips .chip");
chips.forEach(function(b){b.addEventListener("click",function(){kind=b.getAttribute("data-kind")||"Installation";chips.forEach(function(x){x.setAttribute("aria-pressed",x===b?"true":"false")})})});
var btn=document.getElementById("prep-btn"),out=document.getElementById("prep-out");
if(btn){btn.addEventListener("click",function(){
  var srv=document.getElementById("srv").value;
  var msg=document.getElementById("city-in").value.trim();
  var subj="Demande de devis ("+srv+" — "+kind+") — "+NAME;
  var body="Bonjour,\\n\\nPrestation : "+srv+"\\nType de projet : "+kind+"\\n\\nDétails :\\n"+(msg||"Merci de me recontacter.");
  if(EMAIL){
    var href="mailto:"+encodeURIComponent(EMAIL)+"?subject="+encodeURIComponent(subj)+"&body="+encodeURIComponent(body);
    out.innerHTML='<a class="btn-link" href="'+href+'">Envoyer ma demande à '+EMAIL+'</a>';
  }else if(PHONE){
    out.innerHTML='Demande prête pour <strong>'+srv+'</strong> ('+kind+'). Appelez le <a href="tel:'+PHONE.replace(/\\s+/g,"")+'">'+PHONE+'</a>.';
  }else{
    out.textContent="Demande prête : "+srv+" ("+kind+").";
  }
});}
})();`,
  };
}

function genericAssistant(name: string, sections: Array<{ title: string }>, ctx: StudioEntityContext): Pick<CustomCodeBundle, "html" | "js"> {
  const opts = (ctx.services?.length ? ctx.services.map((s) => s.title) : sections.map((s) => s.title)).slice(0, 6);
  const phone = ctx.phone;
  const email = ctx.email;
  const hours = ctx.openingHours ?? [];
  return {
    html: wrapRoot(`<main class="wrap">
  <h1>Assistant pratique — ${esc(name)}</h1>
  <p class="lead">Choisissez votre besoin pour obtenir l'information ou le contact direct.</p>
  <div class="card">
    <div class="chips" id="chips"></div>
    <div id="out" class="result" role="status" aria-live="polite"></div>
  </div>
  ${(phone || email || hours.length) ? `<div class="card"><h2>Contacts & horaires</h2>${hours.length ? `<ul class="list">${hours.slice(0, 4).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}<div class="actions">${phone ? `<a class="btn-link" href="tel:${esc(phone.replace(/\s+/g, ""))}">📞 Appeler</a>` : ""}${email ? `<a class="btn-link alt" href="mailto:${esc(email)}">✉️ Envoyer un email</a>` : ""}</div></div>` : ""}
</main>`),
    js: `(function(){
var OPTIONS=${JSON.stringify(opts)};var chips=document.getElementById("chips"),out=document.getElementById("out");
OPTIONS.forEach(function(t){var b=document.createElement("button");b.type="button";b.className="chip";b.textContent=t;b.setAttribute("aria-pressed","false");b.onclick=function(){Array.prototype.forEach.call(chips.children,function(x){x.setAttribute("aria-pressed","false")});b.setAttribute("aria-pressed","true");out.textContent="Sélectionné : « "+t+" » — consultez la fiche dédiée dans l'application."};chips.appendChild(b)});
})();`,
  };
}

export function generateCustomCode(args: {
  category: BusinessCategory;
  appName: string;
  city?: string;
  palette: AccessiblePalette;
  fontBody: string;
  title: string;
  purpose: string;
  sections: Array<{ title: string }>;
  context?: StudioEntityContext;
}): CustomCodeBundle {
  const { category, appName, city, palette, fontBody, context = {} } = args;
  let body: Pick<CustomCodeBundle, "html" | "js">;
  let title = args.title;
  if (category === "municipality") {
    body = municipalityCitizenHub(city ?? appName, context);
    title = `Espace citoyen`;
  } else if (category === "restaurant" || category === "bakery" || category === "food_shop") {
    body = portionsCalculator(appName, context);
    title = "Calculateur de portions";
  } else if (category === "association_club") {
    body = cotisationCalculator(appName, context);
    title = "Calculateur de cotisation";
  } else if (category === "service_artisan" || category === "professional_services") {
    body = artisanProjectAssistant(appName, city, context);
    title = category === "service_artisan" ? "Préparateur de devis" : "Assistant projet";
  } else {
    body = genericAssistant(appName, args.sections, context);
    title = "Assistant d'orientation";
  }
  return { title, purpose: args.purpose, html: body.html, css: baseCss(palette, fontBody), js: body.js };
}
