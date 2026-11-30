-- Un dossier par requestKey. Un nouveau dossier est compté à sa date de création.
-- Les deux parcours inscrivent INTAKE. Le plugin inscrit aussi PLUGIN_CONFIRMED.
-- Une version web reconnue identifie le contrat du devis public. Un appel direct
-- à cette même API peut le reproduire. Les tests et les indésirables sont inclus.
-- flexweb.rapport_fin accepte la dernière date incluse pour une comparaison historique.
WITH horloge AS (
  SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date AS aujourd_hui
),
fenetre AS (
  SELECT least(aujourd_hui,
               coalesce(nullif(current_setting('flexweb.rapport_fin', true), '')::date + 1, aujourd_hui)) AS fin_exclue
  FROM horloge
),
jours AS (
  SELECT fin_exclue - 28 + jour AS reception
  FROM fenetre CROSS JOIN generate_series(0, 27) AS serie(jour)
),
dossiers AS (
  SELECT (p."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date AS reception,
         p."offerSnapshot" #>> '{publicQuote,version}' AS version_devis,
         p."offerSnapshot" #>> '{publicQuote,service}' AS service,
         EXISTS (SELECT 1 FROM "AutomationEvent" e WHERE e."projectId" = p.id AND e.type = 'INTAKE') AS intake,
         EXISTS (SELECT 1 FROM "AutomationEvent" e WHERE e."projectId" = p.id AND e.type = 'PLUGIN_CONFIRMED') AS plugin_confirme
  FROM "SalesProject" p CROSS JOIN fenetre
  WHERE p."createdAt" >= ((fin_exclue - 28)::timestamp AT TIME ZONE 'Europe/Paris' AT TIME ZONE 'UTC')
    AND p."createdAt" < (fin_exclue::timestamp AT TIME ZONE 'Europe/Paris' AT TIME ZONE 'UTC')
),
classes AS (
  SELECT reception,
         CASE
           WHEN intake AND plugin_confirme THEN 'plugin'
           WHEN intake AND service IN ('site', 'application', 'automation')
             AND version_devis IN ('2026-09-11', '2026-09-11-ttc', '2026-09-24-ttc') THEN 'web'
           ELSE 'autres'
         END AS origine
  FROM dossiers
)
SELECT jours.reception AS jour_paris,
       count(origine) AS projets_enregistres_bruts,
       count(*) FILTER (WHERE origine = 'plugin') AS plugin_confirme,
       count(*) FILTER (WHERE origine = 'web') AS devis_web_contrat_public,
       count(*) FILTER (WHERE origine = 'autres') AS autres_indetermines
FROM jours LEFT JOIN classes USING (reception)
GROUP BY jours.reception
ORDER BY jours.reception;
