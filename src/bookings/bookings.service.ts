import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { DateTime } from 'luxon';
import { UniqueConstraintError } from 'sequelize';
import { AppException } from '../common/app.exception';
import type { Host } from '../hosts/host.model';
import { HostsService } from '../hosts/hosts.service';
import { generateSlots } from '../slots/slot-engine';
import { Booking, BookingStatus } from './booking.model';
import type { CreateBookingDto } from './dto/create-booking.dto';
import type { ListBookingsQueryDto } from './dto/list-bookings-query.dto';

@Injectable()
export class BookingsService {
  constructor(
    private readonly hostsService: HostsService,
    @InjectModel(Booking)
    private readonly bookingModel: typeof Booking,
  ) {}

  async create(
    dto: CreateBookingDto,
    now: DateTime = DateTime.utc(),
  ): Promise<Booking> {
    const host = await this.loadHost(dto.hostId);
    const startUtc = this.parseAndCheckFutureStart(dto.start, now);
    this.assertMatchesHostSlot(host, startUtc);

    const endUtc = startUtc.plus({ minutes: host.slotMinutes });

    try {
      return await this.bookingModel.create({
        hostId: host.id,
        startAt: startUtc.toJSDate(),
        endAt: endUtc.toJSDate(),
        guestName: dto.guest.name,
        guestEmail: dto.guest.email,
        status: BookingStatus.Confirmed,
      });
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_TAKEN',
          'This slot is already booked.',
        );
      }
      throw error;
    }
  }

  async cancel(id: string): Promise<Booking> {
    // Atomic conditional update avoids read-then-write races on concurrent cancel requests.
    const [affectedCount, updatedRows] = await this.bookingModel.update(
      { status: BookingStatus.Cancelled },
      {
        where: { id, status: BookingStatus.Confirmed },
        returning: true,
      },
    );

    if (affectedCount > 0 && updatedRows[0]) {
      return updatedRows[0];
    }

    const existing = await this.bookingModel.findByPk(id);
    if (!existing) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Booking not found.',
      );
    }

    return existing;
  }

  async list(query: ListBookingsQueryDto): Promise<Booking[]> {
    await this.loadHost(query.hostId);

    const where: { hostId: string; status?: BookingStatus } = {
      hostId: query.hostId,
    };
    if (query.status) {
      where.status = query.status;
    }

    return this.bookingModel.findAll({
      where,
      order: [['startAt', 'ASC']],
    });
  }

  private async loadHost(hostId: string): Promise<Host> {
    try {
      return await this.hostsService.findOne(hostId);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'HOST_NOT_FOUND',
          'Host not found.',
        );
      }
      throw error;
    }
  }

  private parseAndCheckFutureStart(start: string, now: DateTime): DateTime {
    const startUtc = DateTime.fromISO(start, { zone: 'utc' });
    if (!startUtc.isValid || startUtc.millisecond !== 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_SLOT',
        'Start time does not match an available slot for this host.',
      );
    }

    if (startUtc.toMillis() <= now.toUTC().toMillis()) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'PAST_SLOT',
        'Cannot book a slot in the past.',
      );
    }

    return startUtc;
  }

  private assertMatchesHostSlot(host: Host, startUtc: DateTime): void {
    const hostLocalDate = startUtc.setZone(host.timezone).toISODate();
    if (!hostLocalDate) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_SLOT',
        'Start time does not match an available slot for this host.',
      );
    }

    const validSlots = generateSlots(
      {
        timezone: host.timezone,
        slotMinutes: host.slotMinutes,
        weeklyHours: host.weeklyHours,
      },
      hostLocalDate,
    );

    const normalizedStart = startUtc.toISO({ suppressMilliseconds: true });
    if (!normalizedStart || !validSlots.includes(normalizedStart)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_SLOT',
        'Start time does not match an available slot for this host.',
      );
    }
  }
}
