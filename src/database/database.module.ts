import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SequelizeModule } from '@nestjs/sequelize';
import { Booking } from '../bookings/booking.model';
import type { EnvironmentVariables } from '../config/env.validation';
import { Host } from '../hosts/host.model';

@Module({
  imports: [
    SequelizeModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (
        configService: ConfigService<EnvironmentVariables, true>,
      ) => ({
        dialect: 'postgres',
        host: configService.getOrThrow('POSTGRES_HOST', { infer: true }),
        port: configService.getOrThrow('POSTGRES_PORT', { infer: true }),
        username: configService.getOrThrow('POSTGRES_USER', { infer: true }),
        password: configService.getOrThrow('POSTGRES_PASSWORD', {
          infer: true,
        }),
        database: configService.getOrThrow('POSTGRES_DB', { infer: true }),
        models: [Host, Booking],
        synchronize: false,
      }),
    }),
  ],
  exports: [SequelizeModule],
})
export class DatabaseModule {}
