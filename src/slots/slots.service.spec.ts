import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Booking, BookingStatus } from '../bookings/booking.model';
import { AppException } from '../common/app.exception';
import { HostsService } from '../hosts/hosts.service';
import { GetSlotsQueryDto } from './dto/get-slots-query.dto';
import { SlotsService } from './slots.service';

describe('SlotsService', () => {
  let service: SlotsService;
  const mockHostsService = {
    findOne: jest.fn(),
  };
  const mockBookingModel = {
    findAll: jest.fn(),
  };

  const host = {
    id: '11111111-1111-4111-8111-111111111111',
    timezone: 'Asia/Kolkata',
    slotMinutes: 30,
    weeklyHours: [{ day: 1, start: '10:00', end: '13:00' }],
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        SlotsService,
        { provide: HostsService, useValue: mockHostsService },
        { provide: getModelToken(Booking), useValue: mockBookingModel },
      ],
    }).compile();

    service = moduleRef.get(SlotsService);
  });

  it('returns all 6 slots when none are booked and now is before all slots', async () => {
    mockHostsService.findOne.mockResolvedValue(host);
    mockBookingModel.findAll.mockResolvedValue([]);

    const result = await service.getAvailableSlots(
      host.id,
      '2026-12-07',
      new Date('2026-12-07T00:00:00Z'),
    );

    expect(result).toEqual({
      hostId: host.id,
      date: '2026-12-07',
      timezone: 'Asia/Kolkata',
      slots: [
        '2026-12-07T04:30:00Z',
        '2026-12-07T05:00:00Z',
        '2026-12-07T05:30:00Z',
        '2026-12-07T06:00:00Z',
        '2026-12-07T06:30:00Z',
        '2026-12-07T07:00:00Z',
      ],
    });
    expect(mockBookingModel.findAll).toHaveBeenCalledTimes(1);
    const findAllArg = (
      mockBookingModel.findAll.mock.calls[0] as [
        { where: { hostId: string; status: BookingStatus } },
      ]
    )[0];
    expect(findAllArg.where.hostId).toBe(host.id);
    expect(findAllArg.where.status).toBe(BookingStatus.Confirmed);
  });

  it('excludes confirmed bookings and slots at or before now', async () => {
    mockHostsService.findOne.mockResolvedValue(host);
    mockBookingModel.findAll.mockResolvedValue([
      { startAt: new Date('2026-12-07T05:30:00Z') },
    ]);

    const result = await service.getAvailableSlots(
      host.id,
      '2026-12-07',
      new Date('2026-12-07T05:00:00Z'),
    );

    expect(result.slots).toEqual([
      '2026-12-07T06:00:00Z',
      '2026-12-07T06:30:00Z',
      '2026-12-07T07:00:00Z',
    ]);
  });

  it('returns empty slots on Saturday without querying bookings', async () => {
    mockHostsService.findOne.mockResolvedValue(host);

    const result = await service.getAvailableSlots(
      host.id,
      '2026-12-12',
      new Date('2026-12-01T00:00:00Z'),
    );

    expect(result.slots).toEqual([]);
    expect(mockBookingModel.findAll).not.toHaveBeenCalled();
  });

  it('propagates HOST_NOT_FOUND AppException when host does not exist', async () => {
    mockHostsService.findOne.mockRejectedValue(
      new AppException(
        HttpStatus.NOT_FOUND,
        'HOST_NOT_FOUND',
        'Host not found.',
      ),
    );

    await expect(
      service.getAvailableSlots(
        host.id,
        '2026-12-07',
        new Date('2026-12-01T00:00:00Z'),
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
      response: {
        error: { code: 'HOST_NOT_FOUND', message: 'Host not found.' },
      },
    });
  });
});

describe('GetSlotsQueryDto', () => {
  it('accepts valid YYYY-MM-DD dates and rejects invalid or missing dates', async () => {
    const valid = plainToInstance(GetSlotsQueryDto, { date: '2026-12-07' });
    expect(await validate(valid)).toHaveLength(0);

    for (const payload of [
      { date: '2026-02-30' },
      { date: '2026-13-45' },
      {},
    ]) {
      const invalid = plainToInstance(GetSlotsQueryDto, payload);
      const errors = await validate(invalid);
      expect(errors).toHaveLength(1);
      expect(errors[0].constraints?.isCalendarDate).toBe(
        'date must be a valid date in YYYY-MM-DD format',
      );
    }
  });
});
