# Protection des demandes de devis

Les formulaires de la publication verrouillée utilisent deux archives indépendantes, sur `/demarrer/` et `/demarrer/application/`. Rebâtir uniquement le composant Astro ne remplace pas ces deux archives.

## Vérification locale

- `node --test tests/automation-proxy.test.mjs` vérifie le refus d’un contrôle manquant ou invalide avant le CRM et la transmission d’un devis valide à un destinataire simulé.
- `node scripts/quote/test-turnstile-archive.mjs` lit le HTML et les modules publics en GET, applique le correctif en mémoire et exécute les deux parcours avec Chromium. Le fournisseur anti-robot et tous les POST de devis sont simulés. Utiliser `CHROME_BIN` pour sélectionner un exécutable Chromium déjà installé.

## Conditions de publication du correctif

1. Créer le widget géré pour `flex-web.fr`. Configurer la clé publique pour le build et la clé secrète pour la fonction du site de production. Aucun secret ne doit entrer dans une archive du navigateur, un reçu ou Git.
2. Exécuter `node scripts/quote/release-turnstile.mjs --prepare BASE_PRODUCTION` dans le checkout vérifié. Le script compare le manifeste complet de la base verrouillée et de l’aperçu, les fichiers de routage, la fonction planifiée et les règles Edge. Le correctif remplace les deux HTML et la seule fonction `automation`, et ajoute quatre fichiers JavaScript avec des noms propres à leur contenu. La réception des demandes de contact est vérifiée en lecture seule. La détection des formulaires à la compilation est temporairement suspendue puis rétablie par le flux Netlify habituel.
3. Vérifier les deux formulaires avec le fournisseur et le CRM simulés, puis la disponibilité de la clé secrète en contexte de production. Une prévisualisation immuable ne peut pas déposer de devis. Le script garde le reçu et la fonction empaquetée dans le cache local privé de cette copie du dépôt.
4. Après validation, exécuter `node scripts/quote/release-turnstile.mjs --publish BASE_PRODUCTION` dans le même checkout. La fonction est reconstruite et comparée à l’empreinte approuvée. Le script crée une nouvelle copie de production, la vérifie avant promotion et contrôle ensuite que le point d’entrée canonique refuse un dépôt sans jeton. L’aperçu ne peut pas être promu directement. Une autre publication active interrompt la procédure.
5. Les anciens onglets ouverts avant l’activation peuvent demander un rechargement. En cas d’échec en production, diagnostiquer et préparer un nouveau correctif en conservant les preuves.
