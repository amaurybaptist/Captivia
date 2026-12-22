import { Prisma, PrismaClient } from '@prisma/client';
import { EQUIPMENT_LABELS } from '../src/equipment/equipment-defaults';
import { RETIRED_SPECIES } from '../src/species/retired-species';
import { importBreedsBulk } from './breeds-bulk';
import { catalogProfile } from './catalog-profile';
import { applyCorrections } from './apply-corrections';
import { importEnrichment } from './import-enrichment';
import { importLegislation } from './import-legislation';
import { importNames } from './import-names';

// ============================================
// SEED PROD — Données éditoriales uniquement
// ============================================
// Ce seed est SÛR pour la production :
//  - Aucun compte utilisateur, aucun animal, aucune routine, aucune préférence créés.
//  - Idempotent : uniquement des upserts (findUnique/create/update) par ID explicite
//    ou par clé naturelle (speciesId, locale) / (speciesId, country) / (speciesId, type, order).
//  - SpeciesRoutineTemplate (Module D) : générés par catégorie depuis SpeciesProfile.
//  - Rien n'est détruit, sauf les lignes de matériel de la première version de ce seed, remplacées.
//  - Exécutable autant de fois que nécessaire (`npx prisma db seed`).
//
// Pour les fixtures de démo (user test, Rango, routine), voir seed-dev.ts.

const prisma = new PrismaClient();

// Exporté pour permettre aux seed-dev/seed (wrappers) de fermer le client
// après avoir appelé main().
export { prisma };

// GBIF species IDs
const SPECIES_IDS = {
  BOA_CONSTRICTOR: 2448340,
  IGUANA_IGUANA: 5220648,
  GECKO_LEOPARD: 5221172, // Eublepharis macularius
  TORTUE: 551789, // Trachemys scripta
  PYTHON_ROYAL: 7587934, // Python regius
};

// ============================================
// Validation helpers
// ============================================

interface SpeciesProfileData {
  speciesId: number;
  commonNameFr: string;
  scientificName: string;
  category: string;
  subcategory?: string;
  domesticationType: string;
  description?: string | null;
  /** Page d'où vient la description (attribution CC BY-SA pour Wikipédia). */
  sourceUrl?: string | null;
}

function validateSpeciesProfile(data: SpeciesProfileData): boolean {
  if (!data.speciesId || !data.commonNameFr || !data.scientificName || !data.category || !data.domesticationType) {
    console.warn(`⚠️ Invalid SpeciesProfile: missing required fields for species ${data.speciesId}`);
    return false;
  }
  const validCategories = ['mammifère', 'reptile', 'amphibien', 'oiseau', 'poisson', 'insecte', 'arachnide'];
  if (!validCategories.includes(data.category)) {
    console.warn(`⚠️ Invalid category for species ${data.speciesId}: ${data.category}`);
    return false;
  }
  const validDomestication = ['domestique', 'semi-domestique', 'NAC'];
  if (!validDomestication.includes(data.domesticationType)) {
    console.warn(`⚠️ Invalid domesticationType for species ${data.speciesId}: ${data.domesticationType}`);
    return false;
  }
  return true;
}

/** Crée ou met à jour les fiches ; les sections sourcées viennent de import-enrichment.ts. */
async function seedProfiles(profiles: SpeciesProfileData[]): Promise<number> {
  let count = 0;
  for (const species of profiles) {
    if (species.speciesId in RETIRED_SPECIES || !validateSpeciesProfile(species)) continue;
    const data = {
      ...catalogProfile(species),
      category: species.category,
      subcategory: species.subcategory,
      domesticationType: species.domesticationType,
    };
    // Une description et sa source s'écrivent ensemble ; sans description ici, celle posée par
    // l'enrichissement est conservée.
    const text = data.description
      ? { description: data.description, sourceUrl: species.sourceUrl ?? null }
      : { description: undefined };
    await prisma.speciesProfile.upsert({
      where: { speciesId: species.speciesId },
      update: { ...data, ...text },
      create: { speciesId: species.speciesId, ...data, ...text },
    });
    count++;
  }
  return count;
}

export async function main() {
  console.log('🌱 Starting PROD seed (editorial data only)...');

  // ============================================
  // 0. SpeciesProfile
  // ============================================
  // species-data.ts : animaux les plus courants ; species-massive-data.ts : autres espèces,
  // générées par scripts/enrich-species.ts. Aucune section ici (alimentation, habitat, santé…) :
  // une donnée d'élevage n'entre en base que sourcée, par import-enrichment.ts.
  console.log('📋 Seeding SpeciesProfiles...');
  const { SPECIES_DATABASE } = await import('./species-data');
  const { MASSIVE_SPECIES_DATABASE } = await import('./species-massive-data');
  const profileCount = await seedProfiles([...SPECIES_DATABASE, ...MASSIVE_SPECIES_DATABASE]);
  console.log(`✅ Seeded ${profileCount} species profiles`);

  // ============================================
  // 0b. SpeciesRoutineTemplate (Module D) — générés par catégorie
  // ============================================
  // La catégorie est lue depuis SpeciesProfile (en base) : une espèce sans
  // profil n'a pas de modèles, une catégorie inconnue reçoit le défaut
  // (nourrissage quotidien). Upsert idempotent par (speciesId, type, order).
  console.log('🗓️ Seeding SpeciesRoutineTemplates (par catégorie)...');

  const { getRoutineTemplatesForCategory } = await import('./species-routine-templates');

  const speciesProfiles = await prisma.speciesProfile.findMany({
    select: { speciesId: true, category: true },
  });

  // Existant en base : on n'upsert que les modèles absents ou modifiés
  // (évite ~5 000 allers-retours inutiles à chaque relance du seed).
  const existingTemplates = await prisma.speciesRoutineTemplate.findMany();
  const existingByKey = new Map(existingTemplates.map((t) => [`${t.speciesId}|${t.type}|${t.order}`, t]));

  let routineTemplateCount = 0;
  for (const profile of speciesProfiles) {
    const templates = getRoutineTemplatesForCategory(profile.category);
    for (const tpl of templates) {
      routineTemplateCount++;
      const current = existingByKey.get(`${profile.speciesId}|${tpl.type}|${tpl.order}`);
      if (
        current &&
        current.active &&
        current.name === (tpl.name ?? null) &&
        current.frequency === tpl.frequency &&
        JSON.stringify(current.schedule) === JSON.stringify(tpl.schedule)
      ) {
        continue;
      }
      await prisma.speciesRoutineTemplate.upsert({
        where: {
          speciesId_type_order: {
            speciesId: profile.speciesId,
            type: tpl.type,
            order: tpl.order,
          },
        },
        update: {
          name: tpl.name,
          frequency: tpl.frequency,
          schedule: tpl.schedule,
          active: true,
        },
        create: {
          speciesId: profile.speciesId,
          type: tpl.type,
          name: tpl.name,
          frequency: tpl.frequency,
          schedule: tpl.schedule,
          order: tpl.order,
          active: true,
        },
      });
    }
  }
  console.log(`✅ Seeded ${routineTemplateCount} species routine templates (${speciesProfiles.length} espèces)`);

  // ============================================
  // 1. RecommendedEquipment (Prioritaire)
  // ============================================
  console.log('📦 Seeding RecommendedEquipment...');

  // Un objet par ligne, sans puissance ni dimension : aucune source ne les donnait, et la section
  // « Habitat » de la fiche porte les valeurs sourcées. `labelKey` se déduit de la catégorie.
  const equipment: Array<{ speciesId: number | null; items: Array<[category: string, searchTerm: string]> }> = [
    {
      speciesId: null,
      items: [
        ['thermostat', 'thermostat terrarium'],
        ['thermometre', 'thermomètre hygromètre terrarium'],
      ],
    },
    {
      speciesId: SPECIES_IDS.BOA_CONSTRICTOR,
      items: [
        ['terrarium', 'terrarium serpent'],
        ['chauffage', 'chauffage terrarium'],
        ['substrat', 'substrat terrarium'],
        ['cachette', 'cachette serpent'],
        ['gamelle', 'gamelle eau terrarium'],
      ],
    },
    {
      speciesId: SPECIES_IDS.GECKO_LEOPARD,
      items: [
        ['terrarium', 'terrarium gecko'],
        ['chauffage', 'chauffage terrarium'],
        ['substrat', 'substrat terrarium'],
        ['cachette', 'cachette gecko'],
        ['gamelle', 'gamelle eau terrarium'],
      ],
    },
    {
      speciesId: SPECIES_IDS.IGUANA_IGUANA,
      items: [
        ['terrarium', 'terrarium iguane'],
        ['uvb', 'éclairage UVB terrarium'],
        ['chauffage', 'chauffage terrarium'],
        ['branche', 'branche terrarium'],
        ['gamelle', 'gamelle eau terrarium'],
      ],
    },
    {
      speciesId: SPECIES_IDS.TORTUE,
      items: [
        ['aquaterrarium', 'aquaterrarium tortue'],
        ['filtration', 'filtre aquaterrarium'],
        ['chauffage', 'chauffage aquaterrarium'],
        ['uvb', 'éclairage UVB tortue'],
        ['plateforme', 'plateforme tortue aquatique'],
      ],
    },
    {
      speciesId: SPECIES_IDS.PYTHON_ROYAL,
      items: [
        ['terrarium', 'terrarium serpent'],
        ['chauffage', 'chauffage terrarium'],
        ['cachette', 'cachette serpent'],
        ['substrat', 'substrat terrarium'],
        ['gamelle', 'gamelle eau terrarium'],
      ],
    },
  ];
  const allEquipment = equipment.flatMap(({ speciesId, items }) =>
    items.map(([category, searchTerm], order) => ({
      id: `${speciesId ?? 'general'}-${category}`,
      speciesId,
      category,
      label: EQUIPMENT_LABELS[category].label,
      size: null,
      searchTerms: [searchTerm],
      order,
    })),
  );
  // Lignes de la première version (« 120x60x60cm », « 300W »), reconnues à leur identifiant numéroté.
  const seededIds = equipment.map((entry) => entry.speciesId ?? 'general');
  await prisma.recommendedEquipment.deleteMany({
    where: {
      OR: seededIds.flatMap((id) =>
        ['cage', 'chauffage', 'substrat', 'cachette', 'gamelle', 'uvb', 'branche', 'filtration', 'alimentation', 'pince', 'thermostat', 'thermometre', 'pulverisateur', 'desinfectant'].map(
          (category) => ({ id: { startsWith: `${id}-${category}-` } }),
        ),
      ),
    },
  });
  for (const { id, ...item } of allEquipment) {
    await prisma.recommendedEquipment.upsert({ where: { id }, update: item, create: { id, ...item } });
  }

  console.log(`✅ Created ${allEquipment.length} equipment recommendations`);

  // ============================================
  // Magasins / liens d'affiliation (NAC FR/BE)
  // ============================================
  // Pas de deleteMany ici : upsert par nom → idempotent, ne détruit jamais
  // les magasins existants (même ceux ajoutés manuellement).
  console.log('🏪 Seeding AffiliateStores (upsert, idempotent)...');

  // Vrais magasins partenaires à ajouter ici (aucune URL factice en production).
  const affiliateStores: Prisma.AffiliateStoreCreateInput[] = [];

  for (const store of affiliateStores) {
    const existing = await prisma.affiliateStore.findFirst({ where: { name: store.name } });
    if (existing) {
      await prisma.affiliateStore.update({
        where: { id: existing.id },
        data: store,
      });
    } else {
      await prisma.affiliateStore.create({ data: store });
    }
  }

  console.log(`✅ Upserted ${affiliateStores.length} affiliate stores (magasins)`);

  // ============================================
  // Races (breeds-data.json) — W5-01
  // ============================================
  // createMany skipDuplicates par lots : idempotent, n'écrase aucune fiche existante.
  console.log('🐕 Seeding breeds (breeds-data.json, createMany skipDuplicates)...');
  const breeds = await importBreedsBulk(prisma);
  console.log(`✅ Breeds: ${breeds.valid}/${breeds.total} valides, ${breeds.profilesCreated} nouveaux profils`);
  if (breeds.errors.length) {
    for (const e of breeds.errors.slice(0, 20)) console.error('  ❌', e);
    throw new Error(`Import des races : ${breeds.errors.length} fiche(s) invalide(s)`);
  }

  // ============================================
  // Enrichissement éditorial (prisma/enrichment/out/*.json) — W5-02
  // ============================================
  // Ne crée que les sections manquantes, validées et sourcées (jamais d'écrasement).
  console.log('📚 Seeding enrichment (sections manquantes sourcées)...');
  const enrichment = await importEnrichment(prisma);
  console.log(`✅ Enrichment: ${enrichment.files} lots, ${enrichment.entries} fiches, ${enrichment.reviewed} datées (lastReviewedAt),`, enrichment.created);
  if (enrichment.skipped.length) {
    console.log(`  ⚠️  ${enrichment.skipped.length} section(s) ignorée(s) (invalides ou non sourcées)`);
  }

  // Valeurs fausses déjà en base : remplacées seulement si elles n'ont pas été retouchées depuis.
  const corrections = await applyCorrections(prisma);
  console.log(`✅ Corrections: ${corrections.applied} appliquée(s), ${corrections.already} déjà en place`);
  for (const s of corrections.skipped) console.log(`  ⚠️  ${s}`);

  // ============================================
  // Réglementation (prisma/legislation/<PAYS>.json) : seule source des lignes non relues
  // ============================================
  const legislation = await importLegislation(prisma);
  console.log(`✅ Legislation: ${legislation.written} écrites, ${legislation.unchanged} inchangées, ${legislation.removed} retirées, ${legislation.kept} relues conservées`);

  // ============================================
  // Noms par langue, puis texte de recherche de toutes les fiches
  // ============================================
  const names = await importNames(prisma);
  console.log(`✅ Names: ${names.written} écrits, ${names.removed} remplacés ou retirés ; ${names.searchTextUpdated} textes de recherche recalculés`);

  console.log('\n🎉 PROD seed completed successfully!');
}

// Exécution directe : `npx prisma db seed` ou `npm run seed:prod`.
// (Quand seed-dev.ts importe main(), ce bloc est ignoré.)
if (require.main === module) {
  main()
    .catch((e) => {
      console.error('❌ Seed prod failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
