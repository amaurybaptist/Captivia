# Réglementation des espèces

Ce que les textes officiels prévoient pour un particulier qui détient un animal, par espèce et par pays.
C'est une lecture des textes, pas un avis juridique.

## Où est la donnée

- `backend/prisma/legislation/<PAYS>.json` : seule source. Un fichier par pays (`FR`), par Région belge
  (`BE-WAL`, `BE-VLG`, `BE-BRU`) et pour l'Union (`EU`, commerce et espèces envahissantes).
- `backend/prisma/import-legislation.ts` : import en base, table `SpeciesLegislation`.
- `backend/src/legislation/legislation-entry.ts` : régimes et codes. Leur phrase, dans les six langues,
  est sous `species.law` dans `frontend/messages/*.json`.

Une entrée porte le régime, les seuils, les conditions, les variantes (forme domestique ou sauvage,
sexe, taille…) et les clés des extraits qui la fondent (`refs`). Un extrait est une courte citation
exacte, avec son article. Le texte complet n'est pas copié : seule son empreinte (`sha256`) est gardée.

## Règles

1. Pas de régime sans extrait. Quand les textes ne répondent pas, `regime` vaut `null` et `reasonCode`
   dit pourquoi.
2. L'absence d'une espèce dans une liste ne vaut ni autorisation ni interdiction, sauf si le texte pose
   lui-même cette règle ; l'extrait la cite alors.
3. `doubt` garde la question à faire trancher par un juriste. L'écran signale le doute.
4. Tout reste « à confirmer » (`needsReview`). Seule une personne qualifiée le lève, en base, en mettant
   `details.needsReview` à `false` et `status` à la valeur relue. L'import ne touche plus cette ligne.
5. Les races héritent de l'espèce. `breedRules` ajoute la règle des races qu'un texte nomme.

## Importer

Depuis `backend/` :

```bash
npm run seed:legislation
```

L'import est rejouable : un second passage n'écrit rien. Il remplace les lignes non relues par le contenu
des fichiers, retire celles qui n'y sont plus et garde les lignes relues. `seed-prod` l'appelle aussi.

## Mettre à jour

1. Relancer le contrôle, depuis `backend/` : `npm run check:legislation` (ou `-- FR LU`). Il rouvre chaque
   texte et y cherche chaque extrait. `ABSENT` : la règle a changé ou l'adresse aussi. `À OUVRIR` : le site
   refuse la lecture automatique ou publie un PDF ; ouvrir la page dans un navigateur.
2. Chercher les textes parus depuis la date de consultation, surtout les échéances ci-dessous. Un extrait
   retrouvé ne prouve pas qu'aucune nouvelle règle n'est parue.
3. Corriger le fichier du pays : extrait, article, `version` et `sha256` du texte, régime, `checkedOn`.
   Pour l'empreinte, enregistrer les textes en `.txt` sous `<dossier>/<PAYS>/<id>.txt` et lancer
   `npm run check:legislation -- --from <dossier>`.
4. Faire relire chaque changement par une seconde personne qui rouvre le texte.
5. `npm run check:legislation -- --doc`, puis `npx jest legislation` et l'import.

Tous les six mois au moins, et à ces dates :

| Échéance | Effet |
| --- | --- |
| 2 janvier 2027 | Espagne : le Real Decreto 986/2026 sur l'identification s'applique |
| 7 août 2027 | Union : le vison d'Amérique entre sur la liste des espèces envahissantes |
| 31 août 2030 | Union : puce pour tout chien ou chat vendu ou donné |
| 31 août 2036, 31 août 2041 | Union : puce pour tous les chiens, puis tous les chats |
| Non datée | France : liste des espèces autorisées à la compagnie (code de l'environnement, L. 413-1 A) |
| Non datée | Espagne : liste positive et liste des espèces domestiques (loi 7/2023) |

## Textes lus

<!-- textes : npm run check:legislation -- --doc -->

### BE-BRU (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Règlement (UE) n° 1143/2014 relatif aux espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement d'exécution (UE) 2016/1141, liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement (UE) 2016/429 (santé animale)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0429) | 2016-03-31 |
| [Loi du 14 août 1986 relative à la protection et au bien-être des animaux (version bruxelloise)](https://faolex.fao.org/docs/pdf/bel89100.pdf) | 2022-05-12 |
| [Arrêté royal du 16 juillet 2009 fixant la liste des mammifères non détenus à des fins de production qui peuvent être détenus](https://faolex.fao.org/docs/pdf/bel90952.pdf) | 2009-07-16 |
| [Annexe 1re de l'arrêté royal du 16 juillet 2009 (liste publiée par Bruxelles Environnement)](https://environnement.brussels/media/4906/download) | 2026-12-22 |
| [Annexe de l'arrêté du Gouvernement de la Région de Bruxelles-Capitale du 26 novembre 2020, liste des reptiles qui peuvent être détenus](https://environnement.brussels/media/4907/download) | 2021-06-01 |
| [Ordonnance du 1er mars 2012 relative à la conservation de la nature (publication au Moniteur belge)](https://environnement.brussels/media/5048/download) | 2012-04-17 |
| [Ordonnance du 1er mars 2012, annexes II.2 et IV (pages en image, transcrites à la lecture)](https://environnement.brussels/media/5048/download) | 2012-04-17 |
| [Liste coordonnée des installations classées (rubriques 10 et 115), arrêté du 4 mars 1999](https://app.bruxellesenvironnement.be/listes/?nr_list=ic_list) | 2026-12-22 |
| [Quel animal pouvez-vous adopter ou détenir ? (Bruxelles Environnement)](https://environnement.brussels/citoyen/agir-pour-lenvironnement/veiller-au-bien-etre-animal/quel-animal-pouvez-vous-adopter-ou-detenir) | 2026-12-22 |
| [Identification et enregistrement des animaux (Bruxelles Environnement)](https://environnement.brussels/citoyen/agir-pour-lenvironnement/veiller-au-bien-etre-animal/identification-et-enregistrement-des-animaux) | 2026-12-22 |
| [Faut-il un permis d'environnement pour l'accueil et l'élevage d'animaux ? (Bruxelles Environnement)](https://environnement.brussels/citoyen/reglementation-et-inspection/obligations-et-autorisations/faut-il-un-permis-denvironnement-pour-laccueil-et-lelevage-danimaux) | 2026-12-22 |
| [Le permis d'environnement, qu'est-ce que c'est ? (Bruxelles Environnement)](https://environnement.brussels/pro/services-et-demandes/permis-denvironnement/le-permis-denvironnement-quest-ce-que-cest) | 2026-12-22 |
| [Stérilisez et identifiez votre chat (Bruxelles Environnement)](https://environnement.brussels/citoyen/agir-pour-lenvironnement/veiller-au-bien-etre-animal/sterilisez-et-identifiez-votre-chat-pour-son-bien-etre-et-sa-securite) | 2026-06-03 |

Non lus :

- Version consolidée 2026 de la loi du 14 août 1986, de l'arrêté du 26 novembre 2020 et de l'ordonnance du 1er mars 2012 : Accès refusé par le site ; textes lus dans les copies de la FAO et de Bruxelles Environnement.
- Arrêté du 23 mai 2024 sur l'identification et l'enregistrement des chiens et des chats : Accès refusé par le site ; règle lue sur les pages de Bruxelles Environnement.
- Règlements communaux et de police sur les chiens dangereux : Compétence communale ; site en refus, aucun règlement ouvert.

### BE-VLG (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Règlement (UE) n° 1143/2014 relatif aux espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement d'exécution (UE) 2016/1141, liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/eli/reg_impl/2016/1141/2025-08-07?locale=fr) | 2025-08-07 |
| [Règlement (UE) 2016/429 (santé animale)](https://eur-lex.europa.eu/eli/reg/2016/429/oj?locale=fr) | 2016-03-31 |
| [Vlaamse Codex Dierenwelzijn van 17 mei 2024](https://codex.vlaanderen.be/PrintDocument.ashx?id=1039852) | 2026-12-22 |
| [Koninklijk besluit van 16 juli 2009, lijst van niet voor productiedoeleinden gehouden zoogdieren die gehouden mogen worden](https://codex.vlaanderen.be/PrintDocument.ashx?id=1029686) | 2026-12-22 |
| [Besluit van de Vlaamse Regering van 22 maart 2019, lijst van reptielen die gehouden mogen worden](https://codex.vlaanderen.be/PrintDocument.ashx?id=1031543) | 2026-12-22 |
| [Lijst van reptielen die gehouden mogen worden : bijlage van het ontwerpbesluit (document soumis au Gouvernement flamand, VR 2019 2203 DOC.0358)](https://themis.vlaanderen.be/files/b8f377ba-d655-11e9-b422-0242ac1b0005/download) | 2019-03-22 |
| [Besluit van de Vlaamse Regering van 15 mei 2009 (Soortenbesluit)](https://codex.vlaanderen.be/PrintDocument.ashx?id=1018227) | 2026-12-22 |
| [Besluit van de Vlaamse Regering van 24 mei 2024, identificatie, registratie en sterilisatie van katten](https://codex.vlaanderen.be/PrintDocument.ashx?id=1039881) | 2026-12-22 |
| [Besluit van de Vlaamse Regering van 24 mei 2024, identificatie en registratie van honden](https://codex.vlaanderen.be/PrintDocument.ashx?id=1039854) | 2026-12-22 |
| [VLAREM II (bijlage 1, rubriek 9)](https://codex.vlaanderen.be/PrintDocument.ashx?id=1003794) | 2026-12-22 |
| [Decreet van 25 april 2014 betreffende de omgevingsvergunning](https://codex.vlaanderen.be/PrintDocument.ashx?id=1024690) | 2026-12-22 |
| [Directive 92/43/CEE (Habitats), annexe IV](https://eur-lex.europa.eu/eli/dir/1992/43/2025-07-14?locale=fr) | 2025-07-14 |
| [Besluit van de Vlaamse Regering van 15 juni 2018, welzijn van in gevangenschap gehouden roofvogels](https://codex.vlaanderen.be/PrintDocument.ashx?id=1029679) | 2026-12-22 |
| [Règlement délégué (UE) 2019/2035 (identification des animaux terrestres)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32019R2035) | 2019-12-05 |

Non lus :

- Bijlage du besluit du 22 mars 2019 (reptiles), version imprimée au Moniteur belge : Accès refusé par le site ; annexe lue dans le document officiel du Gouvernement flamand du 22 mars 2019.
- Règlements communaux et de police sur les chiens dangereux : Compétence communale ; site régional en refus 403, aucun règlement ouvert.
- Règles AFSCA d'enregistrement des porcs, ovins, caprins, volailles (Sanitel) : Non ouvert : seules les règles européennes ont été lues.
- Arrêté fixant l'entrée en vigueur de l'article 8, § 1er, du Codex : Le Codex affiche l'article 8 comme en vigueur ; l'arrêté d'entrée en vigueur lui-même n'a pas été trouvé.

### BE-WAL (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Règlement (UE) n° 1143/2014 relatif aux espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement d'exécution (UE) 2016/1141, liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement (UE) 2016/429 (santé animale)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0429) | 2016-03-31 |
| [Code wallon du bien-être des animaux (décret du 4 octobre 2018)](https://faolex.fao.org/docs/pdf/bel199948.pdf) | 2019-08-28 |
| [Loi du 12 juillet 1973 sur la conservation de la nature (coordination du SPW)](https://www.cms.int/sites/default/files/document/cms_nlp_bel_loi_nature_1973.pdf) | 2021-09-06 |
| [Nomenclature des installations classées, arrêté du Gouvernement wallon du 4 juillet 2002, rubriques 92.53.02 et 01.3x](https://permis-environnement.spw.wallonie.be/home/ressources/choix-des-rubriques.html) | 2026-12-22 |
| [Parlement de Wallonie, réponse ministérielle du 19 novembre 2024 sur les listes positives](https://www.parlement-wallonie.be/pwpages?p=interp-questions-voir&type=28&iddoc=130009) | 2024-11-19 |
| [Vade-mecum du Service public de Wallonie, détention d'animaux exotiques non domestiques (publié par la Ville de Marche-en-Famenne)](https://www.marche.be/wp-content/uploads/2022/08/20140407_NAC_Vade_mecum.pdf) | 2014-04-07 |
| [Arrêté du Gouvernement wallon du 27 novembre 2003, dérogations aux mesures de protection des oiseaux (consolidation de 2021)](https://www.cms.int/sites/default/files/document/cms_nlp_bel_arrete_wallon_oiseaux_2003.pdf) | 2021-07-08 |
| [Parlement de Wallonie, réponse ministérielle du 26 mai 2023 sur les chats Bengal et Savannah](https://www.parlement-wallonie.be/pwpages?p=interp-questions-voir&type=28&iddoc=118866) | 2023-05-26 |
| [Parlement de Wallonie, réponse ministérielle du 15 juillet 2025 sur les listes positives](https://www.parlement-wallonie.be/pwpages?p=interp-questions-voir&type=28&iddoc=135196) | 2025-07-15 |

Non lus :

- Arrêté du 24 juillet 2018 fixant la liste des mammifères qui peuvent être détenus (annexe) : Site en refus depuis cette machine ; aucun autre canal officiel ouvert.
- Annexe V de l'arrêté du 4 juillet 2002 (animaux exotiques soumis à permis) : Site en refus depuis cette machine ; aucun autre canal officiel ouvert.
- Arrêté du 25 janvier 2024 sur l'identification et la stérilisation des chats, et règles des chiens : Site en refus depuis cette machine ; aucun autre canal officiel ouvert.
- Décret du 2 mai 2019 sur les espèces exotiques envahissantes : Site en refus depuis cette machine ; aucun autre canal officiel ouvert.
- Loi sur la chasse, version wallonne, article 1erbis : Site en refus depuis cette machine ; aucun autre canal officiel ouvert.
- Version 2026 du Code wallon du bien-être des animaux et de la loi du 12 juillet 1973 : Site en refus depuis cette machine ; aucun autre canal officiel ouvert.
- Règlements communaux et de police sur les chiens dangereux : Compétence communale ; site en refus, aucun règlement ouvert.
- Arrêté du 27 novembre 2003 sur les oiseaux, version du 1er juillet 2026 et annexes II et III : Site en refus depuis cette machine ; lu dans la consolidation de 2021, dont les annexes sont vides.

### CH (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Ordonnance du 23 avril 2008 sur la protection des animaux (OPAn, RS 455.1)](https://www.fedlex.admin.ch/eli/cc/2008/416/fr) | 2026-02-01 |
| [Loi fédérale du 16 décembre 2005 sur la protection des animaux (LPA, RS 455)](https://www.fedlex.admin.ch/eli/cc/2008/414/fr) | 2023-09-01 |
| [Ordonnance de l'OSAV du 2 février 2015 sur la détention des animaux sauvages (RS 455.110.3)](https://www.fedlex.admin.ch/eli/cc/2015/65/fr) | 2015-03-01 |
| [Ordonnance de l'OSAV du 4 décembre 2014 sur la protection des animaux dans le domaine de l'élevage (RS 455.102.4)](https://www.fedlex.admin.ch/eli/cc/2014/747/fr) | 2015-01-01 |
| [Ordonnance du 27 juin 1995 sur les épizooties (OFE, RS 916.401)](https://www.fedlex.admin.ch/eli/cc/1995/3716_3716_3716/fr) | 2026-11-15 |
| [Ordonnance du 10 septembre 2008 sur la dissémination dans l'environnement (ODE, RS 814.911)](https://www.fedlex.admin.ch/eli/cc/2008/614/fr) | 2025-12-01 |
| [Ordonnance du 9 mai 2012 sur l'utilisation confinée (OUC, RS 814.912)](https://www.fedlex.admin.ch/eli/cc/2012/329/fr) | 2025-12-01 |
| [Ordonnance du 29 février 1988 sur la chasse et la protection des mammifères et oiseaux sauvages (OChP, RS 922.01)](https://www.fedlex.admin.ch/eli/cc/1988/517_517_517/fr) | 2026-01-01 |
| [Loi fédérale du 20 juin 1986 sur la chasse et la protection des mammifères et oiseaux sauvages (LChP, RS 922.0)](https://www.fedlex.admin.ch/eli/cc/1988/506_506_506/fr) | 2025-02-01 |
| [Ordonnance du 16 janvier 1991 sur la protection de la nature et du paysage (OPN, RS 451.1)](https://www.fedlex.admin.ch/eli/cc/1991/249_249_249/fr) | 2025-08-01 |
| [Ordonnance du 24 novembre 1993 relative à la loi fédérale sur la pêche (OLFP, RS 923.01)](https://www.fedlex.admin.ch/eli/cc/1993/3384_3384_3384/fr) | 2021-01-01 |
| [Loi fédérale du 16 mars 2012 sur la circulation des espèces de faune et de flore protégées (LCITES, RS 453)](https://www.fedlex.admin.ch/eli/cc/2013/600/fr) | 2023-09-01 |
| [Ordonnance du 4 septembre 2013 sur la circulation des espèces de faune et de flore protégées (OCITES, RS 453.0)](https://www.fedlex.admin.ch/eli/cc/2013/601/fr) | 2023-09-01 |
| [Ordonnance du DFI du 4 septembre 2013 sur le contrôle de la circulation des espèces de faune et de flore protégées (RS 453.1)](https://www.fedlex.admin.ch/eli/cc/2013/602/fr) | 2026-11-01 |
| [Convention du 3 mars 1973 sur le commerce international des espèces de faune et de flore sauvages menacées d'extinction (CITES, RS 0.453), annexes I à III](https://www.fedlex.admin.ch/eli/cc/1975/1135_1136_1136/fr) | 2026-05-01 |

Non lus :

- Lois cantonales sur les chiens (races soumises à autorisation ou interdites, 26 cantons) : L'interface de consultation interrogée a répondu 404 ; aucun texte cantonal ouvert, donc aucune règle de race cantonale reprise.
- Droit cantonal de la chasse et de la protection de la nature (dont Helix pomatia, annexe 4 OPN) : Compétence des cantons, textes non recherchés un par un.

### DE (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Gesetz über Naturschutz und Landschaftspflege (Bundesnaturschutzgesetz – BNatSchG)](https://www.gesetze-im-internet.de/bnatschg_2009/) | 2026-09-30 |
| [Verordnung zum Schutz wild lebender Tier- und Pflanzenarten (Bundesartenschutzverordnung – BArtSchV)](https://www.gesetze-im-internet.de/bartschv_2005/) | 2013-01-21 |
| [Tierschutzgesetz](https://www.gesetze-im-internet.de/tierschg/) | 2022-12-20 |
| [Tierschutz-Hundeverordnung](https://www.gesetze-im-internet.de/tierschhuv/) | 2021-11-25 |
| [Gesetz zur Beschränkung des Verbringens oder der Einfuhr gefährlicher Hunde in das Inland (HundVerbrEinfG)](https://www.gesetze-im-internet.de/hundverbreinfg/) | 2001-04-12 |
| [Verordnung über den Schutz von Wild (Bundeswildschutzverordnung – BWildSchV)](https://www.gesetze-im-internet.de/bwildschv/) | 2018-06-28 |
| [Verordnung zum Schutz gegen die Verschleppung von Tierseuchen im Viehverkehr (Viehverkehrsverordnung – ViehVerkV)](https://www.gesetze-im-internet.de/viehverkv_2007/) | 2020-05-26 |
| [Verordnung zum Schutz gegen die Geflügelpest (Geflügelpest-Verordnung)](https://www.gesetze-im-internet.de/geflpestschv/) | 2018-10-15 |
| [Bayern – Landesstraf- und Verordnungsgesetz (LStVG), Art. 37 Halten gefährlicher Tiere](https://www.gesetze-bayern.de/Content/Document/BayLStVG-37) | 2026-12-15 |
| [Nordrhein-Westfalen – Gifttiergesetz (GiftTierG NRW)](https://recht.nrw.de/lrgv/gesetz/30122025-gifttiergesetz-gifttierg-nrw) | 2025-12-30 |
| [Hessen – Liste gefährlicher Tierarten nach § 43a Abs. 1 Satz 2 HSOG](https://rp-giessen.hessen.de/sites/rp-giessen.hessen.de/files/2022-02/liste_gefaehrlicher_tierarten.pdf) | 2011-03-28 |
| [Hessen – Merkblatt zum Verbot der Haltung gefährlicher Tiere (Regierungspräsidien)](https://rp-giessen.hessen.de/sites/rp-giessen.hessen.de/files/2026-03/halten_gefaehrlicher_tiere_merkblatt_aktualisiert_okt2025_bf.pdf) | 2026-03-01 |
| [Règlement (CE) n° 338/97 relatif à la protection des espèces de faune et de flore sauvages par le contrôle de leur commerce](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01997R0338-20260629) | 2026-06-29 |
| [Règlement (UE) n° 1143/2014 relatif à la prévention et à la gestion de l'introduction et de la propagation des espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement d'exécution (UE) 2016/1141 adoptant la liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Directive 92/43/CEE concernant la conservation des habitats naturels ainsi que de la faune et de la flore sauvages, annexe IV](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01992L0043-20250714) | 2025-07-14 |
| [Liste gefährlicher Tiere wildlebender Arten nach Nr. 37.2 VollzBekLStVG (Landeshauptstadt München)](https://stadt.muenchen.de/dam/jcr%3A267bc627-bc89-48c4-9cfc-048564d1cccb/Liste_gefaehrliche_Tiere.pdf) | 2026-01-01 |
| [Verordnung über Hunde mit gesteigerter Aggressivität und Gefährlichkeit (BayHundAggressV)](https://www.gesetze-bayern.de/Content/Document/BayHundAgressV-1) | 2002-11-01 |
| [Hundegesetz für das Land Nordrhein-Westfalen (LHundG NRW)](https://recht.nrw.de/lrgv/gesetz/27092016-hundegesetz-fuer-das-land-nordrhein-westfalen-landeshundegesetz-lhundg-nrw/) | 2016-09-27 |
| [Hundeverbringungs- und -einfuhrverordnung (HundVerbrEinfVO)](https://www.gesetze-im-internet.de/hundverbreinfvo/) | 2005-06-21 |
| [Vollzug des Landesstraf- und Verordnungsgesetzes (VollzBekLStVG), Nr. 37](https://www.gesetze-bayern.de/Content/Document/BayVV_2011_I_14957-166) | 2026-12-10 |

Non lus :

- Berlin – règles sur les animaux sauvages dangereux et loi sur les chiens : connexion réinitialisée par le serveur
- Hessen – § 43a HSOG, texte consolidé : connexion réinitialisée ; seuls la loi modificative de 2007, la liste et la notice des Regierungspräsidien ont été ouvertes
- Thüringen – loi sur les animaux dangereux : connexion réinitialisée par le serveur
- Hamburg – règles sur les animaux dangereux : connexion réinitialisée par le serveur
- Schleswig-Holstein – règles sur les animaux dangereux : connexion réinitialisée par le serveur
- Niedersachsen – Gefahrtier-Verordnung (GefTVO) : texte officiel non ouvert ; seul un formulaire de Landkreis la cite (interdiction des serpents, lézards, araignées tropicales et scorpions venimeux)
- Bremen – PolizeiVO sur les animaux dangereux : accès refusé (403)
- Autres Länder (Bade-Wurtemberg, Brandebourg, Mecklembourg, Rhénanie-Palatinat, Sarre, Saxe, Saxe-Anhalt) : animaux dangereux et chiens : textes non recherchés un à un ; aucune conclusion tirée

### ES (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Ley 7/2023, de 28 de marzo, de protección de los derechos y el bienestar de los animales](https://www.boe.es/buscar/act.php?id=BOE-A-2023-7936) | 2023-09-29 |
| [Ley 8/2003, de 24 de abril, de sanidad animal](https://www.boe.es/buscar/act.php?id=BOE-A-2003-8510) | 2025-01-02 |
| [Real Decreto 630/2013, de 2 de agosto, por el que se regula el Catálogo español de especies exóticas invasoras](https://www.boe.es/buscar/act.php?id=BOE-A-2013-8565) | 2026-10-20 |
| [Real Decreto 139/2011, de 4 de febrero, para el desarrollo del Listado de Especies Silvestres en Régimen de Protección Especial y del Catálogo Español de Especies Amenazadas](https://www.boe.es/buscar/act.php?id=BOE-A-2011-3582) | 2026-10-20 |
| [Ley 42/2007, de 13 de diciembre, del Patrimonio Natural y de la Biodiversidad](https://www.boe.es/buscar/act.php?id=BOE-A-2007-21490) | 2021-01-01 |
| [Real Decreto 287/2002, de 22 de marzo, por el que se desarrolla la Ley 50/1999 sobre el régimen jurídico de la tenencia de animales potencialmente peligrosos](https://www.boe.es/buscar/act.php?id=BOE-A-2002-6016) | 2007-12-13 |
| [Ley 50/1999, de 23 de diciembre, sobre el régimen jurídico de la tenencia de animales potencialmente peligrosos](https://www.boe.es/buscar/act.php?id=BOE-A-1999-24419) | 2001-12-07 |
| [Real Decreto 479/2004, de 26 de marzo, por el que se establece y regula el Registro general de explotaciones ganaderas](https://www.boe.es/buscar/act.php?id=BOE-A-2004-6426) | 2025-01-02 |
| [Real Decreto 787/2023, de 17 de octubre, sistema de trazabilidad, identificación y registro de determinadas especies de animales terrestres en cautividad](https://www.boe.es/buscar/act.php?id=BOE-A-2023-22499) | 2025-01-02 |
| [Real Decreto 986/2026, de 11 de noviembre, sobre identificación de animales de compañía (publié, applicable le 2 janvier 2027)](https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-23763) | 2026-11-13 |
| [Règlement (UE) n° 1143/2014 relatif à la prévention et à la gestion de l'introduction et de la propagation des espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement d'exécution (UE) 2016/1141 adoptant la liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Real Decreto 216/2019, de 29 de marzo, lista de especies exóticas invasoras preocupantes para las islas Canarias](https://www.boe.es/buscar/act.php?id=BOE-A-2019-4675) | 2019-03-31 |

Non lus :

- Listado positivo de animales de compañía et Listado de especies domésticas de compañía : non publiés : aucune trace dans les sommaires du BOE ouverts d'avril à décembre 2026 ; seul un projet est annoncé
- Règlement d'application de la loi 7/2023 (formation, assurance, conditions par espèce) : non trouvé
- Lois des communautés autonomes sur les animaux de compagnie, la faune et les vaccinations : non ouvertes : aucune conclusion tirée
- Règlements sectoriels des exploitations (volailles, porcs, bovins, équidés) et leurs exemptions pour autoconsommation : non ouverts : une dispense peut exister pour quelques animaux

### EU (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Règlement d'exécution (UE) 2025/1422 mettant à jour la liste des espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32025R1422) | 2025-07-18 |
| [Règlement (CE) n° 865/2006 portant modalités d'application du règlement (CE) n° 338/97](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02006R0865-20250218) | 2025-02-18 |
| [Règlement (CE) n° 338/97 relatif à la protection des espèces de faune et de flore sauvages par le contrôle de leur commerce](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01997R0338-20260629) | 2026-06-29 |
| [Règlement (UE) n° 1143/2014 relatif à la prévention et à la gestion de l'introduction et de la propagation des espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement d'exécution (UE) 2016/1141 adoptant la liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement délégué (UE) 2026/131 sur les mouvements non commerciaux d'animaux de compagnie](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32026R0131) | 2026-04-22 |
| [Règlement (UE) 2026/1818 relatif au bien-être des chiens et des chats et à leur traçabilité](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32026R1818) | 2026-08-10 |

### FR (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Arrêté du 8 octobre 2018 fixant les règles générales de détention d'animaux d'espèces non domestiques](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000037491137) | 2025-09-10 |
| [Arrêté du 11 août 2006 fixant la liste des espèces, races ou variétés d'animaux domestiques](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000789087) | 2006-10-07 |
| [Arrêté du 14 février 2018 relatif à la prévention de l'introduction et de la propagation des espèces animales exotiques envahissantes sur le territoire métropolitain](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000036629851) | 2023-04-07 |
| [Arrêté du 8 janvier 2021 fixant la liste des amphibiens et des reptiles protégés du territoire métropolitain](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000043113964) | 2021-02-12 |
| [Arrêté du 19 novembre 2020 fixant la liste des amphibiens et des reptiles protégés de Guyane](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042601805) | 2020-12-04 |
| [Arrêté du 22 juillet 1993 relatif à la liste des insectes protégés en région Ile-de-France](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000728852) | 2007-04-19 |
| [Arrêté du 23 avril 2007 fixant la liste des mammifères terrestres protégés](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000649682) | 2026-04-01 |
| [Arrêté du 29 octobre 2009 fixant la liste des oiseaux protégés](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000021384277) | 2026-09-09 |
| [Arrêté du 25 mars 2015 fixant la liste des oiseaux protégés de Guyane](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000030439398) | 2020-07-15 |
| [Arrêté du 14 octobre 2019 fixant la liste des amphibiens et des reptiles protégés de Martinique](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000039248508) | 2019-10-23 |
| [Arrêté du 27 avril 1999 établissant la liste des types de chiens susceptibles d'être dangereux](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000210847) | 2000-09-21 |
| [Code rural et de la pêche maritime](https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006071367) | 2026-12-21 |
| [Code de l'environnement](https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006074220) | 2026-12-21 |
| [Règlement d'exécution (UE) 2016/1141 adoptant la liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement (UE) n° 1143/2014 relatif aux espèces exotiques envahissantes](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02014R1143-20191214) | 2019-12-14 |
| [Règlement délégué (UE) 2019/2035 sur l'identification et l'enregistrement des animaux terrestres détenus](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32019R2035) | 2019-12-05 |
| [Sénat, question écrite sur la publication de la « liste positive »](https://www.senat.fr/questions/base/2026/qSEQ260709509.html) | 2026-09-17 |

### GB (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Dangerous Wild Animals Act 1976 (c. 38)](https://www.legislation.gov.uk/ukpga/1976/38) | 2022-06-08 |
| [Dangerous Wild Animals Act 1976 (Modification) (No. 2) Order 2007 (S.I. 2007/2465)](https://www.legislation.gov.uk/uksi/2007/2465) | 2007-10-01 |
| [Dangerous Wild Animals (Northern Ireland) Order 2004 (N.I. 16)](https://www.legislation.gov.uk/nisi/2004/1993) | 2013-01-01 |
| [Animal Welfare (Primate Licences) (England) Regulations 2024 (S.I. 2024/296)](https://www.legislation.gov.uk/uksi/2024/296) | 2026-04-06 |
| [Regulation (EU) No 1143/2014, version assimilée (Grande-Bretagne)](https://www.legislation.gov.uk/eur/2014/1143) | 2025-11-13 |
| [Commission Implementing Regulation (EU) 2016/1141, version assimilée : list of species of special concern](https://www.legislation.gov.uk/eur/2016/1141) | 2019-08-15 |
| [Invasive Alien Species (Enforcement and Permitting) Order 2019 (S.I. 2019/527)](https://www.legislation.gov.uk/uksi/2019/527) | 2025-02-27 |
| [Mink Keeping (Prohibition) (England) Order 2004 (S.I. 2004/100)](https://www.legislation.gov.uk/uksi/2004/100) | 2004-03-24 |
| [Mink Keeping (Prohibition) (Wales) Order 2012 (S.I. 2012/1427)](https://www.legislation.gov.uk/wsi/2012/1427) | 2012-06-01 |
| [Wildlife and Countryside Act 1981 (Keeping and Release and Notification Requirements) (Scotland) Order 2012 (S.S.I. 2012/174)](https://www.legislation.gov.uk/ssi/2012/174) | 2019-04-01 |
| [Prohibition of Keeping or Release of Live Fish (Specified Species) (England) Order 2014 (S.I. 2014/143)](https://www.legislation.gov.uk/uksi/2014/143) | 2014-02-17 |
| [Introduce or keep non-native fish, lobsters and crayfish (Defra, Cefas, Environment Agency)](https://www.gov.uk/guidance/introduce-or-keep-non-native-fish-lobsters-and-crayfish) | 2026-10-15 |
| [ILFA – Aquarium Ornamentals, alphabetic checklist V7 (liste de la licence générale, Angleterre et Galles)](https://www.gov.uk/guidance/introduce-or-keep-non-native-fish-lobsters-and-crayfish) | 2026-10-13 |
| [Avian Influenza (Preventive Measures) (England) Regulations 2006 (S.I. 2006/2701)](https://www.legislation.gov.uk/uksi/2006/2701) | 2024-04-25 |
| [Avian Influenza (Preventive Measures) (Wales) Regulations 2006 (S.I. 2006/2803)](https://www.legislation.gov.uk/wsi/2006/2803) | 2024-09-01 |
| [Avian Influenza (Preventive Measures) (Scotland) Order 2007 (S.S.I. 2007/69)](https://www.legislation.gov.uk/ssi/2007/69) | 2024-09-01 |
| [Wildlife and Countryside Act 1981 (c. 69)](https://www.legislation.gov.uk/ukpga/1981/69) | 2026-11-18 |
| [Wildlife and Countryside Act 1981, Schedule 5](https://www.legislation.gov.uk/ukpga/1981/69/schedule/5) | 2021-03-01 |
| [Conservation of Habitats and Species Regulations 2017 (S.I. 2017/1012)](https://www.legislation.gov.uk/uksi/2017/1012) | 2026-11-26 |
| [Directive 92/43/CEE, annexe IV (à laquelle renvoie le reg. 43 des Habitats Regulations)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01992L0043-20250714) | 2025-07-14 |
| [Council Regulation (EC) No 338/97, version assimilée (Grande-Bretagne)](https://www.legislation.gov.uk/eur/1997/338) | 2026-06-23 |
| [Dangerous Dogs Act 1991 (c. 65)](https://www.legislation.gov.uk/ukpga/1991/65) | 2024-04-01 |
| [Dangerous Dogs (Designated Types) (England and Wales) Order 2023 (S.I. 2023/1164)](https://www.legislation.gov.uk/uksi/2023/1164) | 2023-12-31 |
| [Dangerous Dogs (Exemption Schemes and Miscellaneous Provisions) (England and Wales) Order 2023 (S.I. 2023/1407)](https://www.legislation.gov.uk/uksi/2023/1407) | 2026-07-01 |
| [Microchipping of Cats and Dogs (England) Regulations 2023 (S.I. 2023/468)](https://www.legislation.gov.uk/uksi/2023/468) | 2023-05-20 |
| [Microchipping of Dogs (Scotland) Regulations 2016 (S.S.I. 2016/58)](https://www.legislation.gov.uk/ssi/2016/58) | 2022-06-08 |
| [Microchipping of Dogs (Wales) Regulations 2015 (W.S.I. 2015/1990)](https://www.legislation.gov.uk/wsi/2015/1990) | 2016-04-06 |
| [Equine Identification (England) Regulations 2018 (S.I. 2018/761)](https://www.legislation.gov.uk/uksi/2018/761) | 2020-12-31 |
| [Pigs (Records, Identification and Movement) Order 2011 (S.I. 2011/2154)](https://www.legislation.gov.uk/uksi/2011/2154) | 2020-12-31 |
| [Sheep and Goats (Records, Identification and Movement) (England) Order 2009 (S.I. 2009/3219)](https://www.legislation.gov.uk/uksi/2009/3219) | 2020-12-31 |
| [Cattle Identification Regulations 2007 (S.I. 2007/529)](https://www.legislation.gov.uk/uksi/2007/529) | 2020-12-31 |
| [Animal Welfare (Import of Dogs, Cats and Ferrets) Act 2025 (c. 30)](https://www.legislation.gov.uk/ukpga/2025/30) | 2025-12-02 |
| [Dogs (Northern Ireland) Order 1983 (N.I. 8)](https://www.legislation.gov.uk/nisi/1983/764) | 2024-08-09 |
| [The Dangerous Dogs (Exemption Schemes and Miscellaneous Provisions) (England and Wales) Order 2023 (S.I. 2023/1204)](https://www.legislation.gov.uk/uksi/2023/1204) | 2023-11-14 |
| [The Dangerous Dogs (Designated Types) Order (Northern Ireland) 2024 (S.R. 2024/133)](https://www.legislation.gov.uk/nisr/2024/133) | 2024-07-05 |

Non lus :

- Grey Squirrels (Prohibition of Importation and Keeping) Order 1937 : Ouvert (PDF image, lu à l'œil : « keeping within Great Britain […] is prohibited ») mais sans texte citable ; l'interdiction repose ici sur le règlement 1143/2014 assimilé.
- Règlements écossais et gallois d'identification des équidés, porcs, ovins, caprins et bovins : Repérés dans l'index, non ouverts : seule la version anglaise est citée.
- Texte de la licence générale ILFA (Cefas) : Seuls la page officielle et la liste annexée V7 sont en ligne ; le texte même de la licence n'a pas été trouvé.
- Liste des espèces envahissantes applicable en Irlande du Nord : Non vérifiée : seule la liste assimilée de Grande-Bretagne a été appliquée.
- Écosse et Irlande du Nord : règlements « Habitats » ; Irlande du Nord : règles sur les poissons et les oiseaux captifs : Non ouverts : les fiches ne concluent pas pour ces territoires.

### IT (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Decreto legislativo 5 agosto 2022, n. 135 (animali selvatici ed esotici)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2022-08-05;135) | 2026-12-22 |
| [Decreto 18 dicembre 2025: sostituzione dell’allegato 1 (elenco delle specie detenibili)](https://www.gazzettaufficiale.it/eli/gu/2026/02/16/38/sg/pdf) | 2026-02-16 |
| [Decreto 19 aprile 1996 (animali pericolosi), allegati aggiornati col D.M. 26 aprile 2001](https://gestionewww.regione.vda.it/allegato.aspx?pk=31054) | 2001-05-15 |
| [Legge 7 febbraio 1992, n. 150 (CITES)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1992-02-07;150) | 2026-12-22 |
| [Decreto legislativo 15 dicembre 2017, n. 230 (specie esotiche invasive)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2017-12-15;230) | 2026-12-22 |
| [Decreto legislativo 5 agosto 2022, n. 134 (identificazione e registrazione, SINAC)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2022-08-05;134) | 2026-12-22 |
| [Legge 11 febbraio 1992, n. 157 (fauna selvatica omeoterma)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1992-02-11;157) | 2026-12-22 |
| [D.P.R. 8 settembre 1997, n. 357 (habitat)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1997-09-08;357) | 2026-12-22 |
| [Decreto-legge 3 luglio 2003, n. 159 (aracnidi pericolosi)](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2003-07-03;159) | 2026-12-22 |
| [Ordinanza 6 agosto 2013 (incolumità pubblica dall’aggressione dei cani)](https://www.gazzettaufficiale.it/eli/gu/2013/09/06/209/sg/pdf) | 2013-09-06 |
| [Ordinanza 16 luglio 2026 (proroga dell’ordinanza 6 agosto 2013)](https://www.gazzettaufficiale.it/eli/gu/2026/09/05/206/sg/pdf) | 2026-09-05 |
| [Règlement (CE) nº 338/97 (CITES), version consolidée](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01997R0338-20260629) | 2026-06-29 |
| [Règlement d’exécution (UE) 2016/1141 : liste des espèces exotiques envahissantes préoccupantes pour l’Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement (UE) nº 1143/2014 (espèces exotiques envahissantes)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32014R1143) | 2014-10-22 |
| [Règlement d’exécution (UE) 2025/1422 (mise à jour de la liste de l’Union)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32025R1422) | 2025-07-18 |
| [Directive 92/43/CEE (habitats), version consolidée](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01992L0043-20250714) | 2025-07-14 |
| [Decreto 11 ottobre 2022: elenco degli animali da compagnia prelevabili in natura (G.U. n. 252/2022)](https://www.gazzettaufficiale.it/eli/gu/2022/10/27/252/sg/pdf) | 2022-10-27 |
| [Decreto 2 novembre 2023: identificazione e registrazione degli animali da compagnia, SINAC (G.U. n. 294/2023)](https://www.gazzettaufficiale.it/eli/gu/2023/12/18/294/sg/pdf) | 2023-12-18 |
| [Règlement (UE) 2016/429 relatif aux maladies animales transmissibles](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0429) | 2016-03-31 |

Non lus :

- Manuale operativo I&R (allegato al D.M. 7 marzo 2023) : Le décret publié à la Gazzetta Ufficiale n. 113/2023 renvoie au site du ministère : le seuil de l'élevage familial (volailles, lapins, porcs…) reste inconnu.
- Décret prévu par l'article 4, comma 2, du D.Lgs. 135/2022 (nouvelle liste des espèces dangereuses) : Aucune publication trouvée : le décret de 1996 est donc appliqué, comme le prévoit l'article 17.
- Liste nationale des espèces envahissantes (article 5 du D.Lgs. 230/2017) : Aucun décret trouvé : seule la liste de l'Union est appliquée.
- Gazzetta Ufficiale n. 111 del 15 maggio 2001 (D.M. 26 aprile 2001) : Numéro non téléchargeable : texte lu dans la version coordonnée du site officiel de la Région Vallée d'Aoste.
- Allegato D del D.P.R. 357/1997 : Servi en image par normattiva : les espèces sont citées d'après l'annexe IV de la directive habitats.
- Leggi regionali (élevage de faune sauvage, animaux de compagnie, chiens) : Non ouvertes : les vingt et une régions et provinces autonomes ont leurs propres règles.
- Ordinanza 3 agosto 2015 (chiens : prorogation avec modification) : Repérée dans l'ordonnance de 2026, non ouverte : le texte cité est celui de 2013.

### LU (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Loi du 27 juin 2018 sur la protection des animaux](https://legilux.public.lu/eli/etat/leg/loi/2018/06/27/a537/jo) | 2018-07-03 |
| [Règlement grand-ducal du 16 novembre 2018 fixant les listes des animaux autorisés et les modalités particulières des demandes d'autorisation de détention](https://legilux.public.lu/eli/etat/leg/rgd/2018/11/16/a1055/jo) | 2018-11-24 |
| [Règlement grand-ducal du 5 décembre 2018 déterminant les conditions de détention des animaux](https://legilux.public.lu/eli/etat/leg/rgd/2018/12/05/a1129/jo) | 2018-12-18 |
| [Loi du 9 mai 2008 relative aux chiens](https://legilux.public.lu/eli/etat/leg/loi/2008/05/09/n2/consolide/20230101) | 2023-01-01 |
| [Loi du 18 juillet 2018 concernant la protection de la nature et des ressources naturelles](https://legilux.public.lu/eli/etat/leg/loi/2018/07/18/a771/consolide/20250721) | 2025-07-21 |
| [Règlement grand-ducal du 9 janvier 2009 concernant la protection intégrale et partielle de certaines espèces animales de la faune sauvage](https://legilux.public.lu/eli/etat/leg/rgd/2009/01/09/n3/jo) | 2009-01-09 |
| [Règlement grand-ducal du 15 mars 2016 modifiant le règlement grand-ducal du 9 janvier 2009 (faune protégée)](https://legilux.public.lu/eli/etat/leg/rgd/2016/03/15/n4/jo) | 2016-03-15 |
| [Loi du 25 mai 2011 relative à la chasse](https://legilux.public.lu/eli/etat/leg/loi/2011/05/25/n1/jo) | 2011-05-25 |
| [Règlement (UE) n° 1143/2014 (espèces exotiques envahissantes)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32014R1143) | 2014-10-22 |
| [Règlement d'exécution (UE) 2016/1141 : liste des espèces exotiques envahissantes préoccupantes pour l'Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement (CE) n° 338/97 (commerce des espèces protégées)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01997R0338-20260629) | 2026-06-29 |
| [Règlement (UE) 2016/429 (santé animale)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0429) | 2016-03-09 |
| [Règlement délégué (UE) 2019/2035 (identification et enregistrement des animaux terrestres)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32019R2035) | 2019-06-28 |

Non lus :

- Page de l'Administration luxembourgeoise vétérinaire et alimentaire : Erreur 502 du site ; les pages de guichet.public.lu ont été ouvertes à la place.
- Projets de loi pl/2026/31 et ppl/2025/400 modifiant la loi du 27 juin 2018 : Projets non adoptés, non applicables ; signalés sans être appliqués.
- Loi du 2 avril 2026 relative à la santé animale (article 7, notification des établissements) : Ouverte à la relecture, règlement d'application non recherché : l'enregistrement des volières de compagnie reste à confirmer.
- Projet ppl/2026/355 modifiant la loi sur les chiens : Projet non adopté, non applicable.

### PT (consulté le 2026-12-22)

| Texte | Version lue |
| --- | --- |
| [Portaria n.º 86/2018, de 27 de março (espécies de detenção proibida ou sujeita a registo)](https://diariodarepublica.pt/dr/detalhe/portaria/86-2018-114913772) | 2018-03-28 |
| [Decreto-Lei n.º 121/2017, de 20 de setembro (CITES)](https://diariodarepublica.pt/dr/detalhe/decreto-lei/121-2017-108185253) | 2017-09-20 |
| [Decreto-Lei n.º 92/2019, de 10 de julho (espécies exóticas invasoras)](https://diariodarepublica.pt/dr/detalhe/decreto-lei/92-2019-123025739) | 2019-07-11 |
| [Decreto Legislativo Regional n.º 17/2023/M, anexo II (Lista Regional de Espécies Invasoras, Madeira)](https://ifcn.madeira.gov.pt/) | 2023-04-11 |
| [Decreto-Lei n.º 82/2019, de 27 de junho (identificação dos animais de companhia, SIAC)](https://diariodarepublica.pt/dr/detalhe/decreto-lei/82-2019-122728684) | 2022-06-27 |
| [Decreto-Lei n.º 315/2009, de 29 de outubro (animais perigosos e potencialmente perigosos)](https://diariodarepublica.pt/dr/detalhe/decreto-lei/315-2009-483402) | 2021-01-29 |
| [Portaria n.º 422/2004, de 24 de abril (raças de cães potencialmente perigosos)](https://diariodarepublica.pt/dr/detalhe/portaria/422-2004-222996) | 2004-04-24 |
| [Decreto-Lei n.º 276/2001, de 17 de outubro (proteção dos animais de companhia)](https://diariodarepublica.pt/dr/detalhe/decreto-lei/276-2001-626241) | 2017-08-23 |
| [Decreto-Lei n.º 81/2013, de 14 de junho (NREAP, atividade pecuária)](https://diariodarepublica.pt/dr/detalhe/decreto-lei/81-2013-496729) | 2026-07-17 |
| [Decreto-Lei n.º 140/99, de 24 de abril (Rede Natura 2000), versão original](https://data.dre.pt/eli/dec-lei/140/1999/04/24/p/dre/pt/html) | 1999-04-24 |
| [Decreto-Lei n.º 38/2021, de 31 de maio (Convenções de Berna e de Bona)](https://data.dre.pt/eli/dec-lei/38/2021/05/31/p/dre) | 2021-05-31 |
| [Règlement (CE) nº 338/97 (CITES), version consolidée](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01997R0338-20260629) | 2026-06-29 |
| [Règlement d’exécution (UE) 2016/1141 : liste des espèces exotiques envahissantes préoccupantes pour l’Union](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R1141-20250807) | 2025-08-07 |
| [Règlement (UE) nº 1143/2014 (espèces exotiques envahissantes)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32014R1143) | 2014-10-22 |
| [Portaria n.º 85/2018 (registo de espécimes de espécies protegidas)](https://data.dre.pt/eli/port/85/2018/03/27/p/dre/pt/html) | 2018-03-27 |

Non lus :

- Diário da República : pages « legislação consolidada » : Application JavaScript sans texte servi : les PDF officiels et la base de la Procuradoria-Geral Distrital de Lisboa ont été ouverts à la place. L'absence de modification des Portarias 86/2018 et 85/2018 et du DL 121/2017 depuis leur publication n'a donc pas pu être confirmée.
- Annexes II et III de la Convention de Berne : Le site du Conseil de l'Europe refuse les PDF (403) : l'inscription des espèces indigènes n'est pas affirmée.
- Decreto-Lei n.º 49/2005 (modification du DL 140/99) : Seule la version de 1999 du DL 140/99 a été ouverte.
- Decreto-Lei n.º 202/2004 (gibier en captivité) : Non ouvert : concerne le daim et les autres espèces de gibier.
- Règles propres aux Açores : Non recherchées ; seule la liste régionale de Madère a été ouverte.
- Tableau des têtes normales (annexe II du DL 81/2013) : Le tableau n'est pas repris dans la version textuelle consultée : le nombre d'animaux correspondant à 2 ou 3 CN n'est pas donné.
