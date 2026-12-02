import {priceTiers} from '../../../acquisition-mobile/src/data/pricing.mjs';
import {androidProofFor} from '../../../acquisition-mobile/src/data/android-proof.mjs';

export const androidProofSource = '[FootNation pour Android sur Google Play](' +
  androidProofFor('/applications/android/').href + ') — compte FootNation, société FLEX IMMO dans les informations sur le développeur.';

export const offersReviewed = '2026-11-30';
export const publicAudience = 'Flex-Web développe des sites internet et des applications pour les entreprises et les particuliers. L’équipe, basée à Voglans en Savoie, accompagne ses clients en France, en Suisse romande et en Belgique francophone. Les autres projets francophones sont étudiés à distance. Les échanges se font en français ou en anglais.';
export const publicProof = 'Flex-Web présente FootNation parmi ses réalisations. Sa fiche App Store identifie FLEX IMMO comme développeur et décrit les profils de joueurs et la recherche de clubs sur iPhone et iPad. Le budget de ce projet est privé.';
export const proofStore = 'https://apps.apple.com/fr/app/footnation/id6803557829';

function tiers(service) {
  return priceTiers[service].map(tier => `- ${tier.name.fr} — ${tier.price.fr}. ${tier.scope.fr}`).join('\n');
}

export const publishedPackageSummary = `Offres vérifiées le ${offersReviewed}.

### Sites internet
${tiers('web')}
La création est un paiement unique. Le devis précise le nombre de pages, les contenus, le domaine et l’hébergement.
[Détail des trois formules web](https://flex-web.fr/creation-site-internet/#offres)

### Applications mobiles iOS et Android
${tiers('mobile')}
Ces budgets indicatifs couvrent les deux plateformes. Le devis fixe les écrans, les fonctions, les intégrations, les tests et le calendrier. Les frais de boutique, l’hébergement, les services tiers et la maintenance éventuelle y sont détaillés. Apple et Google décident de la publication dans leurs boutiques.
[Comparer les trois budgets mobiles](https://flex-web.fr/creation-application-mobile/#budgets)

### Autres prestations et options`;

export const publishedProofSummary = `${publicProof}
- [Voir les écrans de FootNation sur l’App Store](${proofStore})
- ${androidProofSource}`;
