import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharpModule = require('sharp');
const sharp = sharpModule as unknown as typeof sharpModule.default;
import { IsString, Matches, MaxLength } from 'class-validator';

export class LabelPhotoDto {
  @IsString()
  @MaxLength(160000)
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/)
  photo: string;
}

/** Un lot n'est proposé que s'il est explicitement identifié par l'étiquette. */
export function extractPrintedBatch(text: string): string | null {
  const values = [
    ...text.matchAll(
      /(?:^|\n|\s)(?:LOT(?:TO|E)?|BATCH|CHARGE|CH\.?\s*[-.]?\s*B\.?)\s*(?:N[°ºO.]\s*)?[:#.-]?\s*([A-Z0-9][A-Z0-9._/-]{2,19})(?=\s|$)/gi,
    ),
  ]
    .map((match) => match[1])
    .filter((v) => /\d/.test(v));
  const distinct = [...new Set(values)];
  return distinct.length === 1 ? distinct[0] : null;
}

function run(binary: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      {
        timeout: 5000,
        maxBuffer: 32 * 1024,
        env: {
          PATH: '/usr/local/bin:/usr/bin:/bin',
          LANG: 'C',
          OMP_THREAD_LIMIT: '1',
        },
      },
      (error, stdout) => {
        if (error) reject(new Error('Label decoder unavailable'));
        else resolve(stdout);
      },
    );
  });
}

@Injectable()
export class VaccineLabelService {
  private active = 0;
  async read(photo: string) {
    if (this.active >= 2) throw new ServiceUnavailableException();
    this.active++;
    let directory: string | undefined;
    try {
      const data = Buffer.from(photo.split(',')[1] ?? '', 'base64');
      if (data.length > 120000 || data[0] !== 0xff || data[1] !== 0xd8)
        throw new BadRequestException();
      // Décodage borné, réencodage sans métadonnées. Fichier temporaire exclusivement local.
      let image: Buffer;
      try {
        image = await sharp(data, { limitInputPixels: 1500000 })
          .resize({ width: 1400, height: 1400, fit: 'inside' })
          .jpeg()
          .toBuffer();
      } catch {
        throw new BadRequestException();
      }
      directory = await mkdtemp(join(tmpdir(), 'captivia-label-'));
      const file = join(directory, 'label.jpg');
      await writeFile(file, image, { mode: 0o600 });
      const [ocr, barcodes] = await Promise.allSettled([
        run('tesseract', [file, 'stdout', '-l', 'eng', '--psm', '11']),
        run('zbarimg', ['--quiet', '--raw', file]),
      ]);
      if (ocr.status === 'rejected' && barcodes.status === 'rejected')
        throw new ServiceUnavailableException();
      const lines =
        barcodes.status === 'fulfilled'
          ? barcodes.value.trim().split(/\r?\n/).filter(Boolean)
          : [];
      return {
        batch:
          ocr.status === 'fulfilled' ? extractPrintedBatch(ocr.value) : null,
        barcode: lines.length === 1 && lines[0].length <= 200 ? lines[0] : null,
      };
    } finally {
      try {
        if (directory) await rm(directory, { recursive: true, force: true });
      } finally {
        this.active--;
      }
    }
  }
}
