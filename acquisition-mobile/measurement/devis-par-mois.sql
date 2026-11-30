-- Un dossier CRM par clé de demande acceptée, y compris les confirmations du plugin.
-- Prisma stores these timestamp-without-time-zone values in UTC.
WITH demandes AS (
  SELECT
    to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM') AS mois,
    "offerSnapshot" #>> '{publicQuote,service}' AS service_brut,
    CASE WHEN strpos(message, E'\n\nBesoin du client :\n') > 0
      THEN substring(split_part(message, E'\n\nBesoin du client :\n', 1)
                     FROM E'\nDécouverte déclarée par le client : ([^\n]+)\\.(?:\nIndications de l’assistant — Projet : [^\n]+)?$')
    END AS reponse
  FROM "SalesProject"
),
canaux(libelle, source) AS (
  VALUES ('ChatGPT', 'chatgpt'), ('Gemini', 'gemini'), ('Claude', 'claude'),
    ('Copilot', 'copilot'), ('Perplexity', 'perplexity'), ('Grok', 'grok'),
    ('Google', 'google'), ('Bing', 'bing'), ('Google ou Bing', 'search'),
    ('Une recommandation', 'referral'), ('Autre', 'other')
)
SELECT mois,
       CASE WHEN service_brut IN ('site', 'application', 'automation')
            THEN service_brut ELSE 'unknown' END AS service,
       coalesce(source, 'unknown') AS source_declaree,
       count(*) AS demandes_recues
FROM demandes LEFT JOIN canaux ON reponse = libelle
GROUP BY 1, 2, 3
ORDER BY 1 DESC, 2, 3;
