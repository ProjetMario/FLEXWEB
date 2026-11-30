-- Accepted form entries only. SalesProject.requestKey is unique across retries.
-- The CRM schema does not identify tests, spam or multichannel duplicates here.
-- This report returns aggregate counts and does not read messages or contacts.
WITH fenetre AS (
  SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date AS aujourd_hui
),
jours AS (
  SELECT aujourd_hui - 28 + jour AS reception
  FROM fenetre CROSS JOIN generate_series(0, 27) AS serie(jour)
),
formulaires AS (
  SELECT ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date AS reception,
         count(*) AS entrees
  FROM "SalesProject" CROSS JOIN fenetre
  WHERE "createdAt" >= ((aujourd_hui - 28)::timestamp AT TIME ZONE 'Europe/Paris' AT TIME ZONE 'UTC')
    AND "createdAt" < (aujourd_hui::timestamp AT TIME ZONE 'Europe/Paris' AT TIME ZONE 'UTC')
  GROUP BY 1
)
SELECT jours.reception AS jour_paris, coalesce(formulaires.entrees, 0) AS formulaires_enregistres_bruts
FROM jours LEFT JOIN formulaires USING (reception)
ORDER BY jours.reception;
