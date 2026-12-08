# Protection des demandes de devis

Les formulaires de la publication verrouillée utilisent deux archives indépendantes, sur `/demarrer/` et `/demarrer/application/`. Rebâtir uniquement le composant Astro ne remplace pas ces deux archives.

## Vérification locale

- `node --test tests/automation-proxy.test.mjs` vérifie le refus d’un contrôle manquant ou invalide avant le CRM et la transmission d’un devis valide à un destinataire simulé.
- `node scripts/quote/test-turnstile-archive.mjs` lit le HTML et les modules publics en GET, applique le correctif en mémoire et exécute les deux parcours avec Chromium. Le fournisseur anti-robot et tous les POST de devis sont simulés. Utiliser `CHROME_BIN` pour sélectionner un exécutable Chromium déjà installé.

## Conditions de publication du correctif

1. Créer le widget géré pour `flex-web.fr`. Configurer la clé publique pour le build et la clé secrète pour la fonction du site de production. Aucun secret ne doit entrer dans une archive du navigateur, un reçu ou Git.
2. Préparer l’aperçu à partir de la publication verrouillée. `scripts/quote/turnstile-archive.mjs` construit uniquement les deux HTML et leurs quatre modules JS propres à partir des octets de cette publication et de la clé **publique**. Le lecteur de fichiers doit associer les routes aux fichiers index.html et les URL Astro aux chemins du manifeste. L’opération refuse les signatures ambiguës.
3. Ajouter un périmètre de publication dédié aux devis. Le flux standard `contact-delta.yml` exige les mêmes fonctions Netlify que la base et ne peut pas publier cette évolution. Utiliser `prepareAutomation` pour empaqueter exclusivement `automation`, conserver la version publiée de `automation-clock`, les Edge Functions, les règles de routage et tous les fichiers étrangers. Vérifier leurs empreintes dans le reçu et la copie de production. Publier le nouveau serveur et les deux nouveaux formulaires ensemble, en conservant la possibilité de restaurer la version précédente.
4. Vérifier les deux formulaires avec des clés d’essai Cloudflare sur un environnement dédié et un CRM simulé. Le domaine canonique est volontairement le seul autorisé par le proxy de production. Aucune clé publique d’essai ne doit être intégrée aux bundles de production. Prévoir un message invitant à recharger un ancien onglet ouvert avant la mise à jour si son formulaire n’envoie pas le jeton.
5. Contrôler que la base verrouillée n’a pas changé avant promotion. Ne pas utiliser un déploiement complet du site pour contourner les protections du correctif différentiel.
