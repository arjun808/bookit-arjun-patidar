import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { HostsModule } from '../hosts/hosts.module';
import { Booking } from './booking.model';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [HostsModule, SequelizeModule.forFeature([Booking])],
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
