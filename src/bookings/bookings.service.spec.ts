import 'reflect-metadata';
import { HttpStatus, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DateTime } from 'luxon';
import { UniqueConstraintError } from 'sequelize';
import { AppException } from '../common/app.exception';
import { HostsService } from '../hosts/hosts.service';
import { Booking, BookingStatus } from './booking.model';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

describe('BookingsService', () => {
  let service: BookingsService;
  const mockHostsService = {
    findOne: jest.fn(),
  };
  const mockBookingModel = {
    create: jest.fn(),
  };

  const host = {
    id: 'ec5b0c2e-a334-46f8-afcd-295803e83409',
    timezone: 'Asia/Kolkata',
    slotMinutes: 30,
    weeklyHours: [{ day: 1, start: '10:00', end: '13:00' }],
  };

  const now = DateTime.fromISO('2026-12-01T00:00:00Z', { zone: 'utc' });

  const validDto: CreateBookingDto = {
    hostId: host.id,
    start: '2026-12-07T04:30:00Z',
    guest: {
      name: 'Arjun',
      email: 'arjun@example.com',
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: HostsService, useValue: mockHostsService },
        { provide: getModelToken(Booking), useValue: mockBookingModel },
      ],
    }).compile();

    service = moduleRef.get(BookingsService);
  });

  it('creates a confirmed booking with computed endAt', async () => {
    mockHostsService.findOne.mockResolvedValue(host);
    const created = {
      id: 'booking-1',
      hostId: host.id,
      startAt: new Date('2026-12-07T04:30:00Z'),
      endAt: new Date('2026-12-07T05:00:00Z'),
      guestName: 'Arjun',
      guestEmail: 'arjun@example.com',
      status: BookingStatus.Confirmed,
    };
    mockBookingModel.create.mockResolvedValue(created);

    const result = await service.create(validDto, now);

    expect(mockBookingModel.create).toHaveBeenCalledWith({
      hostId: host.id,
      startAt: new Date('2026-12-07T04:30:00Z'),
      endAt: new Date('2026-12-07T05:00:00Z'),
      guestName: 'Arjun',
      guestEmail: 'arjun@example.com',
      status: BookingStatus.Confirmed,
    });
    expect(result).toEqual(created);
  });

  it('throws 404 HOST_NOT_FOUND when host does not exist', async () => {
    mockHostsService.findOne.mockRejectedValue(
      new NotFoundException('Host not found.'),
    );

    await expect(service.create(validDto, now)).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
      response: {
        error: { code: 'HOST_NOT_FOUND', message: 'Host not found.' },
      },
    });
  });

  it('throws 400 PAST_SLOT when start is in the past or equal to now', async () => {
    mockHostsService.findOne.mockResolvedValue(host);

    await expect(
      service.create({ ...validDto, start: '2026-11-30T04:30:00Z' }, now),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: {
        error: {
          code: 'PAST_SLOT',
          message: 'Cannot book a slot in the past.',
        },
      },
    });
  });

  it('throws 400 INVALID_SLOT for 10:10 IST and 13:00 IST (end of window)', async () => {
    mockHostsService.findOne.mockResolvedValue(host);

    for (const invalidStart of [
      '2026-12-07T04:40:00Z',
      '2026-12-07T07:30:00Z',
    ]) {
      await expect(
        service.create({ ...validDto, start: invalidStart }, now),
      ).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
        response: {
          error: {
            code: 'INVALID_SLOT',
            message:
              'Start time does not match an available slot for this host.',
          },
        },
      });
    }
  });

  it('throws 409 SLOT_TAKEN when UniqueConstraintError occurs', async () => {
    mockHostsService.findOne.mockResolvedValue(host);
    mockBookingModel.create.mockRejectedValue(new UniqueConstraintError({}));

    await expect(service.create(validDto, now)).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: {
        error: { code: 'SLOT_TAKEN', message: 'This slot is already booked.' },
      },
    });
  });

  it('rethrows unexpected database errors', async () => {
    mockHostsService.findOne.mockResolvedValue(host);
    mockBookingModel.create.mockRejectedValue(new Error('db connection lost'));

    await expect(service.create(validDto, now)).rejects.toThrow(
      'db connection lost',
    );
  });

  it('throws AppException instances cleanly', async () => {
    mockHostsService.findOne.mockResolvedValue(host);
    mockBookingModel.create.mockRejectedValue(new UniqueConstraintError({}));

    await expect(service.create(validDto, now)).rejects.toBeInstanceOf(
      AppException,
    );
  });
});

describe('CreateBookingDto', () => {
  it('validates UTC Z timestamp and guest email', async () => {
    const valid = plainToInstance(CreateBookingDto, {
      hostId: 'ec5b0c2e-a334-46f8-afcd-295803e83409',
      start: '2026-12-07T04:30:00Z',
      guest: { name: 'Arjun', email: 'arjun@example.com' },
    });
    expect(await validate(valid)).toHaveLength(0);

    const nonUtc = plainToInstance(CreateBookingDto, {
      hostId: 'ec5b0c2e-a334-46f8-afcd-295803e83409',
      start: '2026-12-07T10:00:00+05:30',
      guest: { name: 'Arjun', email: 'arjun@example.com' },
    });
    expect(await validate(nonUtc)).toHaveLength(1);

    const badEmail = plainToInstance(CreateBookingDto, {
      hostId: 'ec5b0c2e-a334-46f8-afcd-295803e83409',
      start: '2026-12-07T04:30:00Z',
      guest: { name: 'Arjun', email: 'not-an-email' },
    });
    expect(await validate(badEmail)).toHaveLength(1);
  });
});
