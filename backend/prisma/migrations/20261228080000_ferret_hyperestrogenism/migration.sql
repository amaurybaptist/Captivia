-- Ajout éditorial ciblé à la fiche française du furet domestique (GBIF 5282447).
-- Les trois maladies déjà documentées restent en place, ainsi que toutes les données personnelles.
-- Sur une base neuve encore sans fiche, le seed C001 contient déjà ce repère.
UPDATE "SpeciesHealthContent" h
SET "diseases" = h."diseases" || $ferret$[{"name":"Hyperœstrogénisme de la furette (chaleurs persistantes)","symptoms":"Chez une femelle non stérilisée qui n’ovule pas, les chaleurs peuvent se prolonger. L’excès d’œstrogènes peut inhiber la moelle osseuse et provoquer une anémie grave, des hémorragies et des infections, parfois mortelles. Signes : vulve gonflée, perte de poils, fatigue, gencives pâles, saignements.","prevention":"Organiser avec un vétérinaire NAC la prévention des chaleurs avant la maturité sexuelle : implant hormonal (notamment à base de desloréline) ou stérilisation chirurgicale selon la situation. Le choix dépend de l’animal et des risques surrénaliens ; ne pas attendre des symptômes.","whenToConsult":"Si les chaleurs persistent, contacter rapidement un vétérinaire NAC, sans attendre. Gencives pâles, grande faiblesse, respiration rapide ou saignements : urgence vétérinaire immédiate."}]$ferret$::jsonb,
    "sources" = h."sources" || (SELECT COALESCE(jsonb_agg(s), '[]'::jsonb)
      FROM jsonb_array_elements($ferret$[{"type":"vet","url":"https://www.msdvetmanual.com/exotic-and-laboratory-animals/ferrets/management-of-ferrets","title":"Management of Ferrets — MSD Veterinary Manual"},{"type":"vet","url":"https://www.pdsa.org.uk/pet-help-and-advice/looking-after-your-pet/small-pets/ferrets-as-pets","title":"Ferrets as pets — PDSA"},{"type":"pubmed","url":"https://pubmed.ncbi.nlm.nih.gov/23117991/","title":"Oestrus suppression in female ferrets — PMID 23117991"},{"type":"pubmed","url":"https://pubmed.ncbi.nlm.nih.gov/7196908/","title":"Aplastic anemia associated with estrus in pet ferrets — PMID 7196908"},{"type":"vet","url":"https://vcahospitals.com/veterinary-care/primary/know-your-pet/reproductive-diseases-in-ferrets","title":"Reproductive Diseases in Ferrets — VCA Animal Hospitals"}]$ferret$::jsonb) AS s
      WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(h."sources") AS old WHERE old->>'url' = s->>'url')),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE h."speciesId" = 5282447 AND h."locale" = 'fr'
  AND jsonb_typeof(h."diseases") = 'array'
  AND jsonb_typeof(h."sources") = 'array'
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(h."diseases") AS d
    WHERE lower(d->>'name') LIKE '%hyperœstrog%'
       OR lower(d->>'name') LIKE '%hyperoestrog%'
       OR lower(d->>'name') LIKE '%hyperestrog%'
  );
