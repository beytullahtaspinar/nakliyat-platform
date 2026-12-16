import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { MOBILE_APPS, MOBILE_PLATFORMS, NOTES_MAX, VERSION_PATTERN, type MobileApp, type MobilePlatform } from '../app-versions.js';

/** Boş metin "yok" demek */
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value);
const versionMessage = 'Sürüm 1.2.0 biçiminde olmalı';

export class CheckAppVersionQuery {
  @ApiProperty({ enum: MOBILE_APPS })
  @IsIn(MOBILE_APPS, { message: 'Uygulama musteri ya da firma olmalı' })
  app!: MobileApp;

  @ApiProperty({ enum: MOBILE_PLATFORMS })
  @IsIn(MOBILE_PLATFORMS, { message: 'Platform ios ya da android olmalı' })
  platform!: MobilePlatform;

  @ApiProperty({ example: '1.2.0', description: 'Cihazda kurulu sürüm' })
  @IsString()
  @Matches(VERSION_PATTERN, { message: versionMessage })
  version!: string;
}

export class PlatformVersionDto {
  @ApiProperty({ description: 'Yeni sürüm mağazada: uyarılar açık' })
  @IsBoolean({ message: 'Uyarı anahtarı açık ya da kapalı olmalı' })
  enabled!: boolean;

  @ApiPropertyOptional({ nullable: true, example: '1.2.0', description: 'Mağazada yayında olan son sürüm' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @Matches(VERSION_PATTERN, { message: versionMessage })
  latestVersion!: string | null;

  @ApiPropertyOptional({ nullable: true, example: '1.1.0', description: 'Bunun altı güncellemeden kullanılamaz' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @Matches(VERSION_PATTERN, { message: versionMessage })
  minVersion!: string | null;
}

export class UpdateAppVersionsDto {
  @ApiPropertyOptional({ maxLength: NOTES_MAX, description: 'Uyarıda gösterilen kısa "Yenilikler" metni' })
  @IsOptional()
  @IsString()
  @MaxLength(NOTES_MAX, { message: `Yenilikler metni en fazla ${NOTES_MAX} karakter olabilir` })
  notes?: string;

  @ApiProperty({ type: PlatformVersionDto })
  @ValidateNested()
  @Type(() => PlatformVersionDto)
  ios!: PlatformVersionDto;

  @ApiProperty({ type: PlatformVersionDto })
  @ValidateNested()
  @Type(() => PlatformVersionDto)
  android!: PlatformVersionDto;
}
