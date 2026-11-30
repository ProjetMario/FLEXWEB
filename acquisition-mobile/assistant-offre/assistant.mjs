export const choices = {
  service:['site','application'],
  audience:['business','individual'],
  scope:['launch','grow','integrate'],
};

export const copy = {
  fr:{
    title:'Quelle formule choisir ?', intro:'Répondez à trois questions pour trouver un point de départ et préparer votre devis.',
    service:'Que souhaitez-vous créer ?', site:'Un site internet', application:'Une application mobile iOS et Android',
    audience:'Pour qui faites-vous ce projet ?', business:'Une entreprise ou mon activité professionnelle', individual:'Moi, à titre particulier',
    scope:'De quelles fonctions avez-vous besoin ?', launch:'Présenter une activité ou tester une première idée',
    grow:'Développer sa visibilité ou proposer plusieurs parcours', integrate:'Connecter des outils métier',
    'site-launch':'Présenter mon activité avec un formulaire de contact',
    'site-grow':'Être trouvé sur le web grâce à des contenus structurés',
    'site-integrate':'Relier mon site à un CRM ou à des automatisations',
    'application-launch':'Tester un premier parcours sur iOS et Android',
    'application-grow':'Proposer plusieurs parcours, des comptes ou des paiements',
    'application-integrate':'Connecter l’application à mes outils métier',
    recommend:'Voir ma recommandation', result:'Formule recommandée', edit:'Modifier mes réponses',
    quote:'Demander un devis avec ce récapitulatif', missing:'Choisissez une réponse à chaque question.',
    typeLabel:'Projet', audienceLabel:'Public', scopeLabel:'Fonctions demandées',
    note:'Le devis confirme le périmètre, le prix et le calendrier souhaité.',
    fallback:'Vous pouvez aussi passer directement au devis.',
    siteQuote:'Devis pour un site internet', appQuote:'Devis pour une application mobile',
  },
  en:{
    title:'Which package suits my project?', intro:'Answer three questions to find a starting point and prepare your quote.',
    service:'What would you like to build?', site:'A website', application:'An iOS and Android mobile app',
    audience:'Who is this project for?', business:'A business or my professional activity', individual:'Me, as a private individual',
    scope:'Which features do you need?', launch:'Introduce a business or test an initial idea',
    grow:'Improve visibility or support several user journeys', integrate:'Connect business tools',
    'site-launch':'Introduce my business with a contact form',
    'site-grow':'Help customers find me online with structured content',
    'site-integrate':'Connect my website to a CRM or automations',
    'application-launch':'Test a core user journey on iOS and Android',
    'application-grow':'Support several journeys, accounts or payments',
    'application-integrate':'Connect my app to my business tools',
    recommend:'See my recommendation', result:'Recommended package', edit:'Edit my answers',
    quote:'Request a quote with this summary', missing:'Choose one answer for each question.',
    typeLabel:'Project', audienceLabel:'Audience', scopeLabel:'Requested features',
    note:'Your quote confirms the scope, price and proposed schedule.',
    fallback:'You can also go directly to the quote form.',
    siteQuote:'Request a website quote', appQuote:'Request a mobile app quote',
  },
};

export function recommendation({service,audience,scope}) {
  if (!choices.service.includes(service) || !choices.scope.includes(scope) || !choices.audience.includes(audience)) return null;
  return {service, tier:{launch:'essentielle',grow:'business',integrate:'premium'}[scope]};
}
export function quotePath({service,tier}) {
  return service==='application' ? '/demarrer/application/?offre='+tier : '/demarrer/?service=site&offre='+tier;
}

export function guideQuoteLink(destination,guideId) {
  if(!/^[0-9a-f]{32}$/.test(guideId)) return destination;
  const url=new URL(destination,'https://flex-web.fr');
  if(url.origin!=='https://flex-web.fr' || !['/demarrer/','/demarrer/application/'].includes(url.pathname)) return destination;
  url.searchParams.set('fw_guide',guideId);
  return url.pathname+url.search+url.hash;
}

const identityKey='flexweb-intake-v2';
const randomHex=(random,bytes)=>Array.from(random.getRandomValues(new Uint8Array(bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
function validIdentity(identity) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identity?.requestKey) &&
    /^[0-9a-f]{64}$/.test(identity?.accessToken);
}

export function carryBrief(answers,lang,storage,random,now=Date.now(),destination) {
  const result=recommendation(answers);
  if (!result) return;
  const path=(destination??quotePath(result)).split('?')[0];
  if(!['/demarrer/','/demarrer/application/'].includes(path)) return;
  try {
    storage.setItem('fw-reading-once',JSON.stringify([path,lang]));
    const raw=storage.getItem(identityKey);
    const previous=raw && JSON.parse(raw);
    // An unrecognised pending identity belongs to the intake form. Leave it intact.
    if (raw && !validIdentity(previous)) return;
    const identity=previous??{
      requestKey:random.randomUUID(),
      accessToken:randomHex(random,32),
    };
    const {service,audience,scope}=answers;
    const guideId=randomHex(random,16);
    identity.assistantBrief={version:1,service,audience,scope,createdAt:now,guideId};
    storage.setItem(identityKey,JSON.stringify(identity));
    return guideId;
  } catch { /* The normal link also works when browser storage is unavailable. */ }
}

function mount(root) {
  const form=root.querySelector('[data-assistant-questions]');
  const result=root.querySelector('[data-assistant-result]');
  const link=root.querySelector('[data-assistant-quote]');
  const error=root.querySelector('[data-assistant-error]');
  const tiers=JSON.parse(root.dataset.tiers);
  const paths=JSON.parse(root.dataset.quotePaths);
  const intro=JSON.parse(root.dataset.intro);
  const read=()=>Object.fromEntries(Object.keys(choices).map(name=>[name,form.elements[name].value]));
  const lang=()=>document.documentElement.lang.startsWith('en')?'en':'fr';
  function refreshText() {
    const language=lang(), t=copy[language], {service}=read();
    root.lang=language;
    root.querySelector('[data-assistant-intro]').textContent=intro[language];
    for(const node of root.querySelectorAll('[data-assistant-copy]')) {
      const key=node.dataset.assistantCopy;
      node.textContent=t[service && choices.scope.includes(key)?service+'-'+key:key];
    }
    if(!result.hidden) showResult();
  }
  function showResult() {
    const answers=read();
    const {service,tier}=recommendation(answers);
    const language=lang(), t=copy[language], entry=tiers[service][tier];
    for(const key of Object.keys(choices)) {
      const label=key==='scope'?service+'-'+answers.scope:answers[key];
      root.querySelector('[data-assistant-choice="'+key+'"]').textContent=t[label];
    }
    root.querySelector('[data-assistant-offer]').textContent=entry.name[language]+' · '+entry.price[language];
    root.querySelector('[data-assistant-scope]').textContent=entry.scope[language];
    link.setAttribute('href',paths[service][tier]);
    link.dataset.conversionService=service;
    result.hidden=false;
  }
  form.addEventListener('change',()=>{
    result.hidden=true;
    error.hidden=true;
    refreshText();
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const answers=read();
    if(!recommendation(answers)) {
      error.hidden=false;
      const missing=Object.keys(choices).find(key=>!choices[key].includes(answers[key]));
      form.querySelector('input[name="'+missing+'"]').focus();
      return;
    }
    error.hidden=true;
    showResult();
    root.querySelector('[data-assistant-heading]').focus();
  });
  root.querySelector('[data-assistant-edit]').addEventListener('click',()=>{
    result.hidden=true;
    (form.querySelector('input:checked')??form.querySelector('input')).focus();
  });
  link.addEventListener('click',event=>{
    if(event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const answers=read(), selected=recommendation(answers);
    if(!selected) return;
    const destination=paths[selected.service][selected.tier];
    try {
      const id=carryBrief(answers,lang(),window.sessionStorage,window.crypto,Date.now(),destination);
      link.setAttribute('href',guideQuoteLink(destination,id));
      // The browser follows the link's current href as its default click action.
      // A later back-navigation or a copied link should use the ordinary quote URL.
      setTimeout(()=>link.setAttribute('href',destination),0);
    } catch {}
  });
  document.addEventListener('flexweb:language',refreshText);
  refreshText();
  form.hidden=false;
}
if(typeof document!=='undefined') for(const root of document.querySelectorAll('[data-offer-assistant]')) mount(root);
