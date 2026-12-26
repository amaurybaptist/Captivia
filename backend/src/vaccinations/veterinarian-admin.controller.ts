import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  Equals,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OperatorGuard } from '../common/guards/operator.guard';
import { PrismaService } from '../prisma/prisma.service';
import { Trim } from '../common/dto/field-rules';

export class VerifyVeterinarianDto {
  @Trim()
  @IsEmail()
  @MaxLength(254)
  email: string;
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName: string;
  @IsIn(['BE'])
  country: string;
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  registrationNumber: string;
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  registryReference: string;
  // Confirmation explicite : l'opérateur a contrôlé le registre ET le courrier individuel.
  @Equals(true)
  personallyChecked: boolean;
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/veterinarians')
@UseGuards(JwtAuthGuard, OperatorGuard)
export class VeterinarianAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.prisma.verifiedVeterinarian.findMany({
      take: 100,
      orderBy: { verifiedAt: 'desc' },
    });
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  verify(
    @Req() req: { user: { id: string } },
    @Body() dto: VerifyVeterinarianDto,
  ) {
    const now = new Date();
    const data = {
      email: dto.email.toLowerCase(),
      fullName: dto.fullName,
      country: dto.country,
      registrationNumber: dto.registrationNumber,
      registryReference: dto.registryReference,
      verifiedBy: req.user.id,
      verifiedAt: now,
      expiresAt: new Date(now.getTime() + 365 * 86400000),
      revokedAt: null,
    };
    return this.prisma.$transaction(async (tx) => {
      const vet = await tx.verifiedVeterinarian.upsert({
        where: {
          country_registrationNumber: {
            country: data.country,
            registrationNumber: data.registrationNumber,
          },
        },
        create: data,
        update: data,
      });
      // Toute modification du registre invalide les codes déjà envoyés.
      await tx.vaccinationVisit.updateMany({
        where: { professionalId: vet.id },
        data: {
          professionalId: null,
          challengeHash: null,
          challengeExpiresAt: null,
        },
      });
      return vet;
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@Param('id') id: string) {
    await this.prisma.verifiedVeterinarian.updateMany({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }
}
