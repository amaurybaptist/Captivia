import {
  ArrayMaxSize,
  ArrayUnique,
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsDateString,
  IsArray,
  IsInt,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';
import {
  OptionalNotNull,
  Trim,
  TrimToNull,
} from '../../common/dto/field-rules';

export const VET_APPOINTMENT_STATUSES = [
  'scheduled',
  'done',
  'cancelled',
] as const;
export type VetAppointmentStatus = (typeof VET_APPOINTMENT_STATUSES)[number];

/** Champs facultatifs communs (`null` = effacé). */
class VetAppointmentOptionsDto {
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  reason?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  /** Rappels N jours avant ; tableau vide : aucun. */
  @OptionalNotNull()
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(30, { each: true })
  reminderDays?: number[];

  /** Rappel N heures avant l'heure du rendez-vous ; `null` : aucun. Absent : 2 heures. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  reminderHours?: number | null;
}

export class CreateVetAppointmentDto extends VetAppointmentOptionsDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  vetName: string;

  @IsDateString()
  @IsValidDate()
  date: string;
}

export class UpdateVetAppointmentDto extends VetAppointmentOptionsDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  vetName?: string;

  @OptionalNotNull()
  @IsDateString()
  @IsValidDate()
  date?: string;

  @OptionalNotNull()
  @IsString()
  @IsIn(VET_APPOINTMENT_STATUSES)
  status?: VetAppointmentStatus;
}
