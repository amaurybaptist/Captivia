import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { routineLocale, routineView } from '../routines/routines.service';
import { ensureAnimalOwnership } from '../common/helpers/ownership.helper';
import { findParentSpecies } from '../species/species-parent';

@Injectable()
export class SpeciesRoutinesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Modèles de routines par défaut proposés pour l'espèce d'un animal
   * (utilisés à la création d'un animal / dans la modale d'ajout de routine).
   * Accessible à tous les utilisateurs (pas de gate premium) :
   * ce sont des suggestions génériques, pas un rappel actif.
   *
   * Une race n'a pas de modèles à elle : elle reçoit ceux de son espèce (Golden Retriever → chien).
   * Noms dans la langue demandée, sinon celle du compte ; jours de la semaine en numéros.
   */
  async findTemplatesForAnimal(
    userId: string,
    animalId: string,
    requestedLocale?: string,
  ) {
    const animal = await ensureAnimalOwnership(this.prisma, animalId, userId);
    const locale = await routineLocale(this.prisma, userId, requestedLocale);
    let templates = await this.activeTemplates(animal.speciesId);
    if (templates.length === 0) {
      const parent = await findParentSpecies(this.prisma, animal.speciesId);
      if (parent) templates = await this.activeTemplates(parent.speciesId);
    }
    return templates.map((template) => routineView(template, locale));
  }

  private activeTemplates(speciesId: number) {
    return this.prisma.speciesRoutineTemplate.findMany({
      where: { speciesId, active: true },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });
  }
}
