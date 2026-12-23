import { IsObject } from 'class-validator';

/** Le fichier exporté, tel quel : `readCarnet` en vérifie chaque entrée. */
export class ImportCarnetDto {
  @IsObject()
  carnet: Record<string, unknown>;
}
