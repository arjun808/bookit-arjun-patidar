import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AppException } from '../common/app.exception';
import { CreateHostDto } from './dto/create-host.dto';
import { Host } from './host.model';
import { HostsService } from './hosts.service';

describe('HostsService', () => {
  let service: HostsService;
  const mockHostModel = {
    create: jest.fn(),
    findByPk: jest.fn(),
  };

  const validDto: CreateHostDto = {
    name: 'Priya',
    timezone: 'Asia/Kolkata',
    slotMinutes: 30,
    weeklyHours: [
      { day: 1, start: '10:00', end: '13:00' },
      { day: 2, start: '10:00', end: '13:00' },
    ],
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        HostsService,
        {
          provide: getModelToken(Host),
          useValue: mockHostModel,
        },
      ],
    }).compile();

    service = moduleRef.get(HostsService);
  });

  it('creates a host when weeklyHours are valid', async () => {
    const createdHost = { id: 'uuid-1', ...validDto };
    mockHostModel.create.mockResolvedValue(createdHost);

    const result = await service.create(validDto);

    expect(mockHostModel.create).toHaveBeenCalledWith(validDto);
    expect(result).toEqual(createdHost);
  });

  it('throws INVALID_WORKING_HOURS when end is not after start', async () => {
    await expect(
      service.create({
        ...validDto,
        weeklyHours: [{ day: 1, start: '13:00', end: '10:00' }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: {
        error: {
          code: 'INVALID_WORKING_HOURS',
          message: 'Day 1: end (10:00) must be after start (13:00).',
        },
      },
    });
    expect(mockHostModel.create).not.toHaveBeenCalled();
  });

  it('throws INVALID_WORKING_HOURS when window is shorter than slotMinutes', async () => {
    await expect(
      service.create({
        ...validDto,
        slotMinutes: 60,
        weeklyHours: [{ day: 1, start: '10:00', end: '10:30' }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: {
        error: {
          code: 'INVALID_WORKING_HOURS',
          message:
            'Day 1: window 10:00-10:30 must be at least 60 minutes long.',
        },
      },
    });
  });

  it('throws INVALID_WORKING_HOURS when windows on the same day overlap', async () => {
    await expect(
      service.create({
        ...validDto,
        weeklyHours: [
          { day: 1, start: '10:00', end: '12:00' },
          { day: 1, start: '11:30', end: '13:00' },
        ],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: {
        error: {
          code: 'INVALID_WORKING_HOURS',
          message: 'Day 1: window 11:30-13:00 overlaps with 10:00-12:00.',
        },
      },
    });
  });

  it('allows back-to-back windows on the same day', async () => {
    mockHostModel.create.mockResolvedValue({ id: 'uuid-2' });

    await service.create({
      ...validDto,
      weeklyHours: [
        { day: 1, start: '10:00', end: '12:00' },
        { day: 1, start: '12:00', end: '13:00' },
      ],
    });

    expect(mockHostModel.create).toHaveBeenCalledTimes(1);
  });

  it('throws HOST_NOT_FOUND AppException when host does not exist', async () => {
    mockHostModel.findByPk.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toEqual(
      new AppException(
        HttpStatus.NOT_FOUND,
        'HOST_NOT_FOUND',
        'Host not found.',
      ),
    );
  });

  it('validates IANA timezone in CreateHostDto', async () => {
    const dto = plainToInstance(CreateHostDto, {
      ...validDto,
      timezone: 'Mars/Olympus',
    });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0].constraints?.isIanaTimezone).toBe(
      'timezone must be a valid IANA timezone, e.g. Asia/Kolkata',
    );
  });
});
