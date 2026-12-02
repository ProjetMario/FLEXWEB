# Suivi des devis mobiles et des citations IA

## Objectif commercial

### Dix demandes de devis par jour, toutes offres confondues

Compter chaque projet à sa première demande reçue par formulaire, téléphone, e-mail ou autre canal. Une relance reprend la même clé de projet. Les visites et clics de contact restent dans l’analytique consentie. Utiliser le registre pseudonymisé décrit plus bas, sans nom, téléphone, e-mail ni texte libre.

```sh
python3 acquisition-mobile/measurement/measure.py devis-quotidiens \
  --csv ~/Documents/prive/projets-tous-services.csv
```

Le bilan couvre les 28 derniers jours civils achevés à Paris. Pour le reproduire à une date passée, ajouter par exemple `--fin 2026-11-29`. Le rapport fournit les projets observés pour chacun des 28 jours, le nombre de jours comptant déjà au moins 10 demandes, les tests et les indésirables identifiés, les statuts de qualification et les sources déclarées. Une demande réelle encore en attente ou commercialement non qualifiée compte à sa date de réception.

Ajouter `--export-complet` lorsque les 28 jours et tous les canaux ont été rapprochés. Le rapport indique alors la moyenne réelle, les jours sous l’objectif et les demandes manquantes pour atteindre dix chaque jour. Douze demandes lundi et huit mardi donnent une moyenne de dix, un jour au seuil et deux demandes manquantes mardi. Si la couverture reste inconnue, les observations constituent un minimum et les totaux réels, moyennes et écarts sont marqués `null`. Les services et sources inconnus restent dans le total.

Pour rapprocher le registre des dossiers reçus par le CRM, un accès PostgreSQL de production en lecture seule permet ce contrôle agrégé.

```sh
psql -X -v ON_ERROR_STOP=1 -f acquisition-mobile/measurement/devis-formulaires-28j.sql
```

La période par défaut se termine hier à Paris. Pour comparer deux fenêtres historiques, fixer la dernière date incluse pour cette connexion, par exemple `PGOPTIONS="-c flexweb.rapport_fin=2026-11-29" psql -X -v ON_ERROR_STOP=1 -f acquisition-mobile/measurement/devis-formulaires-28j.sql`. Une date future est ramenée au dernier jour complet.

Pour chaque jour civil à Paris, la requête renvoie le total brut des nouveaux dossiers CRM et trois colonnes qui s’additionnent à ce total. `plugin_confirme` compte les projets confirmés dans le plugin Flex-Web. `devis_web_contrat_public` compte les projets ayant le format reconnu des devis web, y compris les appels directs à la même API. `autres_indetermines` regroupe les dossiers restants, notamment certaines données historiques. Un deuxième événement sur le même projet compte une seule fois. Le registre permet de retirer les tests et indésirables identifiés et de rapprocher les canaux. L’automatisation existante du premier du mois produit le bilan par source du mois civil précédent. Ce bilan glissant complète ce suivi.

### Devis reçus dans le CRM par mois civil

Depuis un poste disposant d’un accès PostgreSQL en lecture au CRM, exécuter
`psql -X -v ON_ERROR_STOP=1 -f acquisition-mobile/measurement/devis-par-mois.sql`.
Utiliser le profil de connexion privé habituel. La sortie donne uniquement le mois
de réception à Paris, le service, la source déclarée et le nombre de demandes enregistrées.
Le mois en cours est partiel. Les deux formulaires de devis proposent la question
facultative « Comment avez-vous connu Flex-Web ? ». Le CRM conserve cette réponse avec
le projet. Le rapport reconnaît la réponse dans les demandes directes et dans les devis accompagnés du récapitulatif de l’assistant. Le texte saisi librement par le client et le canal technique de réception ne servent jamais à déduire la source déclarée. Une demande rejetée ou un clic sur un bouton de contact ne crée aucune ligne.
Les réponses manquantes et les demandes plus anciennes sans source déclarée figurent
sous `unknown`. Un service `application` peut être mobile ou web.

Pour les demandes de devis reçues par téléphone ou via le formulaire de contact général,
consigner le service et, si la personne le précise, sa source dans le registre privé
ci-dessous. Rapprocher ces demandes des projets CRM grâce au même identifiant avant
de compter le total tous canaux. Le rapport sur les formulaires compte les demandes
reçues. La qualification commerciale se suit dans le registre.

Viser **60 nouveaux projets mobiles qualifiés sur 30 jours calendaires**, soit deux par jour en moyenne. Comparer deux fenêtres successives de 30 jours complets, avec la même définition. Conserver les dates de la publication réelle et de la dernière donnée disponible.

Un projet est reçu quand Flex-Web reçoit le formulaire, le message ou l’appel. Une même personne peut porter deux projets distincts. Une relance par e-mail après le formulaire reste le même projet. Le responsable commercial marque « qualifié » quand le demandeur est joignable, décrit un besoin mobile concret et souhaite discuter d’un devis. Garder les contacts à préciser en attente, puis dater le changement de statut.

### Export volontaire et privé

Exécuter localement le script Python 3, depuis la racine du dépôt. Conserver l’export et les résultats en dehors du dépôt, de Netlify et du répertoire public. Remplacer les identifiants par des codes de projet opaques stables. Les catégories ci-dessous suffisent au calcul. Le script fonctionne hors ligne, sans formulaire supplémentaire.

```sh
python3 acquisition-mobile/measurement/measure.py devis \
  --fin 2026-11-22 --csv ~/Documents/prive/projets-mobiles.csv
```

Le CSV UTF-8 utilise cet en-tête dans cet ordre.

```csv
project_key,first_received,updated,channel,service,status,source,country
```

| Champ | Valeurs et règle de saisie |
|---|---|
| project_key | Identifiant aléatoire de 4 à 64 caractères. Utiliser le même entre formulaire, téléphone, e-mail et CRM pour un même projet. |
| first_received, updated | Dates AAAA-MM-JJ en heure de Paris. Garder la première réception réelle, même antérieure à la fenêtre. Exporter les états datés disponibles jusqu’à la fin de chaque période. |
| channel | Premier canal de réception du projet parmi form, plugin, email, phone, other. La valeur plugin correspond à une demande confirmée depuis le plugin Flex-Web. Un clic sur le bouton de contact reste dans l’analytique. |
| service | mobile, site, application, automation, other ou unknown. Employer mobile si l’usage mobile est confirmé et application si le type d’application reste à préciser. |
| status | qualified, pending, unqualified, spam, test. Conserver un état consolidé par projet et par jour. |
| source | Source déclarée parmi chatgpt, gemini, claude, copilot, perplexity, grok, google, bing, referral, partner, direct, other, unknown. La valeur historique search correspond à Google ou Bing sans précision. |
| country | Code ISO de deux lettres, par exemple FR, CH, BE ou CA. ZZ indique un pays inconnu. |

Le script examine le dernier état du projet disponible à la date de fin. Il attribue chaque projet à sa première réception. Il exclut tests et indésirables. Les totaux par source, pays et canal concernent les projets qualifiés. Un export incomplet ou dépourvu d’historique ne permet pas de reconstituer fidèlement une période antérieure. Pour distinguer une donnée manquante d’un vrai zéro, exécuter le calcul uniquement sur un export complet des canaux acceptés. Conserver séparément les visites attribuées avec consentement et les clics sur téléphone et e-mail.

## Questions d’achat posées aux assistants IA

Chaque question est posée en français à ChatGPT, Gemini, Claude, Grok, Microsoft Copilot et Perplexity. Le pays visé est précisé dans la question. Les formulations laissent à l’assistant le choix des prestataires. Les tests portent sur la France, la Suisse romande et la Belgique francophone.

| Panel | Questions d’achat par pays | Réponses prévues |
|---|---|---:|
| `mobile-v2` | Choix d’agence, budget, projet individuel, travail sur le terrain, stores, maintenance, première version et réalisations | 144 |
| `site-budget-v1` | Création d’un premier site internet pas cher, frais restant après la mise en ligne et réalisations à vérifier avant le devis | 54 |

Créer un CSV par panel et par date dans le dossier privé. La colonne `panel` enregistre la version des questions.

```sh
python3 acquisition-mobile/measurement/measure.py panel --date 2026-12-02 --panel mobile-v2 \
  > ~/Documents/prive/panel-mobile-2026-12-02.csv
python3 acquisition-mobile/measurement/measure.py panel --date 2026-12-02 --panel site-budget-v1 \
  > ~/Documents/prive/panel-site-budget-2026-12-02.csv
```

1. Faire un relevé de départ et répéter mensuellement après publication. Pour chaque question, ouvrir une nouvelle conversation, en français, avec la recherche web activée quand elle est proposée. Désactiver la personnalisation si possible. Conserver le même protocole d’un mois à l’autre.
2. Noter le modèle affiché, le jour, la localisation réelle du test et le mode de recherche. Le pays demandé fait partie de la question. Une recherche effectuée depuis la France sur la Suisse reste une recherche depuis la France.
3. Pour une réponse obtenue, inscrire « observe », noter 1 ou 0 pour la mention explicite de Flex-Web et 1 ou 0 pour un lien vers flex-web.fr. Noter l’URL citée et inscrire dans `preuve_privee` la référence à la capture ou à la transcription datée de la réponse, y compris si l’agence est absente. La preuve doit permettre de retrouver la question, l’assistant et sa réponse. Un résultat de recherche ordinaire, une impression ou un clic de contact ne documente pas une réponse d’assistant. Identifier précisément l’agence en cas d’homonyme.
4. Si un assistant est inaccessible, noter « indisponible » et laisser les résultats vides. Garder « a_tester » tant que la question n’a pas été posée. Le dénominateur est le nombre de réponses observées. Publier aussi la couverture, par exemple 12 réponses observées sur les 54 prévues du panel site.
5. Par pays et assistant, diviser les mentions et les citations par les réponses observées. Comparer entre mois, à configuration comparable, et vérifier les URL que les assistants citent. Ce panel échantillonne les réponses à ces questions précises.

Pour calculer les résultats d’une campagne, indiquer la date prévue du panel. La sortie JSON présente les totaux et les ventilations par pays et par assistant.

```sh
python3 acquisition-mobile/measurement/measure.py observations --date 2026-12-02 \
  --csv ~/Documents/prive/panel-site-budget-2026-12-02.csv
```

Une citation requiert un lien HTTP ou HTTPS vers flex-web.fr ou www.flex-web.fr. Une mention sans lien, une absence observée, un test en attente et un assistant indisponible ont chacun leur propre compteur. Le taux de citation utilise uniquement les réponses observées et reste indéterminé tant qu’il n’y en a aucune. Les copies d’un même résultat comptent une fois. Une réponse obtenue remplace un statut en attente ou indisponible. Si deux réponses au même test donnent des catégories contradictoires, le calcul s’arrête pour permettre la vérification de l’observation de référence.

Les anciens fichiers mobiles sans colonne `panel` sont lus avec leurs cinq assistants d’origine et les pays figurant dans le CSV. Le fichier France–Suisse couvre 80 tests et celui à trois pays en couvre 120. Comparer les périodes à questions, pays et assistants identiques. Une observation explicitement guidée vers Flex-Web peut vérifier l’exactitude d’un prix dans un test séparé. Le suivi de la découverte spontanée utilise les formulations sans marque du panel.

## Références disponibles au démarrage

Le contrôle privé de Flex-Web du 13 novembre 2026 a relevé les valeurs suivantes pour **tout le domaine**. Ces rapports constituent des points de référence historiques. La mesure propre aux pages mobiles et celle des demandes qualifiées nécessitent des exports correspondant à la période de publication.

| Mesure | Dernière observation vérifiée dans le rapport historique |
|---|---|
| Pages indexées Google | 64 056 au 9 novembre |
| Pages indexées Bing | 294 à la consultation du 13 novembre |
| Impressions dans les fonctionnalités IA de Google Search | 14 du 14 octobre au 10 novembre |
| Citations Bing AI Performance, Microsoft Copilots and Partners | 12 du 14 octobre au 12 novembre, graphique disponible jusqu’au 10 novembre |
| Devis mobiles qualifiés sur 30 jours | Export commercial privé nécessaire |
| Citations du panel mobile historique de 120 tests prévus | Relevé initial à réaliser |

Pour la recherche, filtrer les pages mobiles réellement publiées dans [Google Search Console](https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Aflex-web.fr) et [Bing Webmaster Tools](https://www.bing.com/webmasters/searchperf?siteUrl=https%3A%2F%2Fflex-web.fr%2F). Conserver les exports datés avec impressions, clics, pages et pays. Comparer une fenêtre de 30 jours achevée avant publication à une fenêtre de 30 jours après publication lorsque les deux rapports couvrent toutes les dates. Les demandes et leur source déclarée viennent du CRM.

À J+7, examiner les pages que les moteurs ont pu lire et les liens vers le devis. À J+30, comparer le volume de projets en attente et qualifiés, leurs pays et les canaux de découverte. Si une offre obtient des impressions mais peu de clics, rapprocher son titre des requêtes réellement affichées. Si les prospects cliquent pour demander un devis sans le transmettre, vérifier le parcours sur mobile avec un test isolé. Si des assistants citent une ancienne prestation, mettre à jour en priorité la page qu’ils citent.

## Pistes de diffusion éditoriale

| Zone | Interlocuteur public | Proposition adaptée |
|---|---|---|
| France | [CCI Savoie](https://www.savoie.cci.fr/) | Proposer à l’équipe transformation numérique une fiche pour les PME sur le cadrage d’un outil métier mobile. |
| Suisse romande | [Chambre vaudoise du commerce et de l’industrie](https://cvci.ch/) | Demander à l’équipe événements si un retour d’expérience sur la première application d’un entrepreneur répond aux questions de ses membres. |
| Belgique francophone | [hub.brussels](https://hub.brussels/fr/services/information-entreprendre/) | Demander quel réseau bruxellois accompagne les porteurs de projets qui doivent arbitrer entre prototype, application et site mobile. |

**Brouillon à personnaliser par destinataire**

Objet proposé — Aider vos entrepreneurs à cadrer une première application mobile

Bonjour,

Je travaille chez Flex-Web, en Savoie. Lorsqu’une entreprise envisage sa première application mobile, elle doit choisir les fonctions à mettre en devis et anticiper les frais de maintenance. Nous pouvons illustrer ces choix avec FootNation, dont la fiche iOS permet de voir le produit.

Est-ce un sujet que vos entrepreneurs vous soumettent ? Si oui, je peux vous envoyer une trame d’atelier ou une fiche pratique pour que votre équipe en apprécie l’intérêt.

Bien cordialement,

L’équipe Flex-Web

Ces pistes sont des propositions à examiner avant tout contact. Aucune démarche de diffusion n’a été engagée.

## Bilans à partir de la mise en production

| Échéance | Décision commerciale |
|---|---|
| J+30 | Comparer les 30 jours écoulés aux 30 jours complets précédant la mise en ligne. Relever les projets reçus, qualifiés et en attente, les clics vers le devis, les pages d’entrée et les citations avec lien. Identifier le premier point de perte. |
| J+60 | Comparer les deux fenêtres de 30 jours. Identifier les pays et les questions qui amènent des projets qualifiés. Renforcer une page citée mais imprécise ou un parcours consulté dont le formulaire est peu utilisé. |
| J+90 | Comparer trois périodes complètes de 30 jours à définition constante. Utiliser les taux de qualification et les motifs donnés par les prospects pour décider quelles offres et quels partenariats développer. |

Les dates partent de la publication sur flex-web.fr. Pour chaque bilan, noter le dernier jour complet disponible dans chaque outil. Si une source manque, laisser la valeur indisponible.
