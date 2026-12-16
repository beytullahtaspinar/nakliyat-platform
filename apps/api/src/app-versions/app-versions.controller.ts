import { BadRequestException, Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../generated/prisma/enums.js';
import { MOBILE_APPS, type MobileApp } from './app-versions.js';
import { AppVersionsService } from './app-versions.service.js';
import { CheckAppVersionQuery, UpdateAppVersionsDto } from './dto/app-versions.dto.js';

/** Mobil uygulama açılışta sorar: güncelleme var mı, zorunlu mu */
@ApiTags('Mobil sürüm')
@Public()
@Controller('app-versions')
export class AppVersionsController {
  constructor(private readonly versions: AppVersionsService) {}

  @Get('check')
  check(@Query() q: CheckAppVersionQuery) {
    return this.versions.check(q.app, q.platform, q.version);
  }
}

@ApiTags('Admin: mobil sürüm')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/app-versions')
export class AdminAppVersionsController {
  constructor(private readonly versions: AppVersionsService) {}

  @Get()
  get() {
    return this.versions.get();
  }

  @Patch(':app')
  update(
    @CurrentUser() admin: AuthUser,
    @Param('app') app: string,
    @Body() dto: UpdateAppVersionsDto,
  ) {
    if (!(MOBILE_APPS as readonly string[]).includes(app)) throw new BadRequestException('Uygulama musteri ya da firma olmalı');
    return this.versions.update(admin.id, app as MobileApp, {
      notes: dto.notes ?? '',
      ios: { enabled: dto.ios.enabled, latestVersion: dto.ios.latestVersion ?? null, minVersion: dto.ios.minVersion ?? null },
      android: { enabled: dto.android.enabled, latestVersion: dto.android.latestVersion ?? null, minVersion: dto.android.minVersion ?? null },
    });
  }
}
