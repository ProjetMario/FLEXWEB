// Labels are generated from known choices, never from visitor-supplied free text.
const projects = {
  site: {name:'Site internet', launch:'Présenter son activité', grow:'Être trouvé sur le web', integrate:'Relier le site au CRM'},
  application: {name:'Application mobile iOS et Android', launch:'Tester un premier parcours', grow:'Proposer plusieurs parcours', integrate:'Connecter l’application aux outils métier'},
};
const audiences = {business:'Entreprise', individual:'Particulier'};
const maxAge = 30 * 60 * 1000;
const keys = ['version','service','audience','scope','createdAt','guideId'];
export const guideIdPattern = /^[a-f0-9]{32}$/;

export function enrichOfferIntake(data, navigation, now = Date.now()) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  // The published Business form sends the 590-euro visibility offer with the
  // older version which only supported simple/complete. The receiver resolves
  // that exact selected offer, including its price, under the September 24 catalogue.
  const quote = data.publicQuote;
  if (data.planId === 'professionnelle' && quote?.service === 'site' && quote.version === '2026-09-11' && quote.tier === 'visibility') {
    data = {...data, publicQuote:{...quote, version:'2026-09-24-ttc'}};
  }
  if (!Object.hasOwn(data, 'assistantBrief')) return data;
  // This property belongs to the assistant. The CRM still receives the native
  // submission contract, even when the optional guide has expired or is malformed.
  const {assistantBrief: brief, ...intake} = data;
  if (!brief || typeof brief !== 'object' || Array.isArray(brief) ||
      Object.keys(brief).length !== keys.length || !keys.every(key => Object.hasOwn(brief, key)) ||
      brief.version !== 1 || !['site','application'].includes(brief.service) ||
      !['business','individual'].includes(brief.audience) || !['launch','grow','integrate'].includes(brief.scope) ||
      !Number.isSafeInteger(brief.createdAt) || brief.createdAt > now || now - brief.createdAt > maxAge) return intake;
  if (typeof brief.guideId !== 'string' || !guideIdPattern.test(brief.guideId) ||
      navigation !== brief.service + '.' + brief.guideId || brief.service !== intake.publicQuote?.service) return intake;
  if (typeof intake.message !== 'string' || intake.message.trim().length < 15 || intake.message.length > 3000) return intake;

  // Attribute the audience to the guide. The final form's profile, offer,
  // price, service, options, identifiers and authored text stay authoritative.
  const project = projects[brief.service];
  const note = 'Indications de l’assistant — Projet : ' + project.name + '. Public indiqué : ' + audiences[brief.audience] + '. Besoin : ' + project[brief.scope] + '.';
  if (intake.message.length + note.length + 2 > 3000) return intake;
  const delimiter = '\n\nBesoin du client :\n';
  const index = intake.message.indexOf(delimiter);
  intake.message = index < 0 ? intake.message + '\n\n' + note :
    intake.message.slice(0,index) + '\n' + note + intake.message.slice(index);
  return intake;
}
