// Two editorial briefs. Each source establishes local context for an illustrative project.
export const localProjectsReviewed = '2026-11-30';
export const localMobileProjects = {
  '/territoires/applications/troyes-10387/': {
    heading: 'À Troyes, comment préparer une application de suivi des pièces textiles ?',
    sourceText: 'Le musée de la Bonneterie de Troyes documente les techniques de fabrication de la maille et conserve des métiers à tricoter.',
    sourceLabel: 'Collections et savoir-faire présentés par les Musées de Troyes',
    source: 'https://musees-troyes.com/expositions/matieres-en-jeu-images-et-formes-textiles/',
    example: 'Exemple illustratif pour un atelier textile. Une personne repère un défaut sur une pièce. Sur son téléphone, elle scanne la référence du lot, choisit le défaut et joint une photo. Le responsable de l’atelier retrouve la pièce à contrôler avant expédition.',
    questions: [
      ['Que doit faire la première version ?', 'Relier une observation à un lot. Commencez avec vos propres étiquettes et une courte liste de défauts. La planification de production et la synchronisation avec le stock peuvent être chiffrées séparément.'],
      ['Comment tester la saisie en atelier ?', 'Prenez deux pièces du même lot et une étiquette illisible. Vérifiez que chaque observation reste distincte et qu’une saisie manuelle permet de retrouver la bonne référence. Si le réseau coupe, le statut doit indiquer si la photo a bien été transmise.'],
    ],
    brief: 'Pour le devis, préparez un exemple d’étiquette, une fiche de contrôle vierge et la liste des téléphones utilisés. Précisez si le responsable doit valider une pièce, tout un lot ou les deux.',
  },
  '/territoires/applications/pantin-93055/': {
    heading: 'À Pantin, comment gérer les inscriptions aux ateliers depuis un téléphone ?',
    sourceText: 'Aux Quatre-Chemins, le centre d’art Les Sheds programme des expositions et des résidences. La Ville de Pantin présente des séances en atelier dans son catalogue culturel pour les écoles.',
    sourceLabel: 'Catalogue culturel 2026–2027 de la Ville de Pantin (PDF)',
    source: 'https://www.pantin.fr/fileadmin/2._PRATIQUE/Vie_scolaire_et_periscolaire_3_-_11_ans/Action_educative/Catalogue_action_educative_et_culturelle_a_l_ecole_2026-2027.pdf',
    example: 'Exemple illustratif pour un collectif qui anime ses propres ateliers. Depuis l’affiche d’une séance, le visiteur ouvre les dates sur son téléphone, réserve une place et reçoit une confirmation. L’animateur dispose de la liste des inscrits du jour.',
    questions: [
      ['Une application installée est-elle nécessaire ?', 'Pour une inscription occasionnelle depuis une affiche, un formulaire web accessible par QR code suffit souvent. Une application peut être utile si les adhérents reviennent pour suivre plusieurs ateliers ou souhaitent recevoir un rappel.'],
      ['Comment éviter deux réservations pour la dernière place ?', 'Définissez une capacité par séance et testez deux inscriptions simultanées. Une seule place doit être confirmée. Prévoyez ensuite ce qu’il se passe si la personne annule et comment le prochain inscrit est prévenu.'],
    ],
    brief: 'Pour chiffrer ce parcours, fournissez un planning de démonstration, les capacités des séances et vos règles d’annulation. Signalez dès le départ si vous souhaitez aussi un paiement en ligne, une liste d’attente ou un contrôle des entrées.',
  },
};

for (const [slug, translation] of Object.entries({
  'troyes-10387': {
    heading: 'How could a textile workshop in Troyes track a garment from a phone?',
    sourceText: 'The Troyes hosiery museum documents local knitwear production and preserves knitting machines.',
    sourceLabel: 'The textile collection described by the museums of Troyes (French)',
    example: 'Illustrative example for a textile workshop. An operator finds a defect, scans the batch reference on a phone, selects the defect and attaches a photo. The workshop manager can then identify the piece to check before shipping.',
    questions: [
      ['What should the first release cover?', 'Link an observation to a batch. Start with your own labels and a short defect list. Production planning and stock integrations can be estimated separately.'],
      ['How would you test it on the workshop floor?', 'Use two pieces from the same batch and an unreadable label. Check that the records stay separate and that the operator can enter the reference manually. If the connection drops, the app should show whether the photo reached the server.'],
    ],
    brief: 'For a quote, prepare a sample label, a blank inspection sheet and a list of the phones in use. Explain whether the manager signs off individual pieces, entire batches or both.',
  },
  'pantin-93055': {
    heading: 'How could a group in Pantin manage workshop bookings from a phone?',
    sourceText: 'In the Quatre-Chemins neighbourhood, Les Sheds hosts exhibitions and artist residencies. The City of Pantin describes workshop sessions in its cultural activities catalogue for schools.',
    sourceLabel: 'City of Pantin cultural activities catalogue for 2026–2027 (PDF, French)',
    example: 'Illustrative example for an independent group running its own workshops. A visitor scans the poster, checks the dates and books a place on a phone. They receive a confirmation, and the organiser sees the bookings for the day.',
    questions: [
      ['Do visitors need to install an app?', 'For an occasional booking from a poster, a QR code linking to a web form is often enough. An app could help returning members follow several workshops or receive reminders.'],
      ['How would you avoid selling the last place twice?', 'Set a capacity for each session and test two simultaneous bookings. Only one should be confirmed. Agree what happens to a cancelled place and how the next person on the waiting list is notified.'],
    ],
    brief: 'To estimate the work, share a sample timetable, session capacities and cancellation rules. Say whether you also need online payments, a waiting list or a check-in facility.',
  },
})) {
  localMobileProjects['/en/locations/applications/' + slug + '/'] = {
    ...translation, lang:'en', source:localMobileProjects['/territoires/applications/' + slug + '/'].source,
  };
}

const escape = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function renderLocalMobileProject(project, {archived = false} = {}) {
  const en = project.lang === 'en';
  const store = 'https://apps.apple.com/fr/app/footnation/id6803557829';
  const caseStudy = archived ? (en ? '/en/case-studies/footnation/' : '/realisations/footnation/') : store;
  const form = archived ? '/demarrer/application/' : '/demarrer/?service=application';
  const resources = en
    ? `<a href="/en/applications/cost/">Compare mobile app budgets for iOS and Android</a> · <a href="${caseStudy}">See the published FootNation app</a> · <a href="/en/contact/">Request a project quote</a>`
    : `<a href="/creation-application-mobile/#budgets">Comparer les trois budgets iOS et Android</a> · <a href="${caseStudy}">Voir les écrans de FootNation, une application publiée</a> · <a href="${form}">Demander un devis pour votre application</a>`;
  return `<section aria-labelledby="local-application-brief"><h2 id="local-application-brief">${escape(project.heading)}</h2>
<p>${escape(project.sourceText)} <a href="${escape(project.source)}">${escape(project.sourceLabel)}</a>.</p>
<p>${escape(project.example)}</p>
${project.questions.map(([question, answer]) => `<h3>${escape(question)}</h3><p>${escape(answer)}</p>`).join('\n')}
<h3>${en ? 'What do you need for a quote?' : 'Que préparer pour le devis ?'}</h3><p>${escape(project.brief)}</p>
<p>${resources}</p>
<p class="meta">${en ? 'Reviewed on' : 'Dossier révisé le'} <time datetime="${localProjectsReviewed}">${en ? '30 November 2026' : '30 novembre 2026'}</time>.</p></section>`;
}
