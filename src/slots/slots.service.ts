import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Booking, BookingStatus } from '../bookings/booking.model';
import { HostsService } from '../hosts/hosts.service';
import { generateSlots } from './slot-engine';

export interface AvailableSlotsResponse {
  hostId: string;
  date: string;
  timezone: string;
  slots: string[];
}

@Injectable()
export class SlotsService {
  constructor(
    private readonly hostsService: HostsService,
    @InjectModel(Booking)
    private readonly bookingModel: typeof Booking,
  ) {}

  async getAvailableSlots(
    hostId: string,
    date: string,
    now: Date = new Date(),
  ): Promise<AvailableSlotsResponse> {
    const host = await this.hostsService.findOne(hostId);

    const generatedSlots = generateSlots(
      {
        timezone: host.timezone,
        slotMinutes: host.slotMinutes,
        weeklyHours: host.weeklyHours,
      },
      date,
    );

    if (generatedSlots.length === 0) {
      return {
        hostId: host.id,
        date,
        timezone: host.timezone,
        slots: [],
      };
    }

    const bookedTimes = await this.findConfirmedBookingTimes(
      host.id,
      generatedSlots,
    );
    const nowMs = now.getTime();

    // Exclude slots at or before `now` as well as already-confirmed bookings.
    const availableSlots = generatedSlots.filter((slotIso) => {
      const slotMs = Date.parse(slotIso);
      return slotMs > nowMs && !bookedTimes.has(slotMs);
    });

    return {
      hostId: host.id,
      date,
      timezone: host.timezone,
      slots: availableSlots,
    };
  }

  private async findConfirmedBookingTimes(
    hostId: string,
    generatedSlots: string[],
  ): Promise<Set<number>> {
    const slotDates = generatedSlots.map((iso) => new Date(iso));

    const bookings = await this.bookingModel.findAll({
      attributes: ['startAt'],
      where: {
        hostId,
        status: BookingStatus.Confirmed,
        startAt: { [Op.in]: slotDates },
      },
    });

    return new Set(bookings.map((booking) => booking.startAt.getTime()));
  }
}
