import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Booking } from '../bookings/booking.model';
import { HostsModule } from '../hosts/hosts.module';
import { SlotsController } from './slots.controller';
import { SlotsService } from './slots.service';

@Module({
  imports: [HostsModule, SequelizeModule.forFeature([Booking])],
  controllers: [SlotsController],
  providers: [SlotsService],
})
export class SlotsModule {}
