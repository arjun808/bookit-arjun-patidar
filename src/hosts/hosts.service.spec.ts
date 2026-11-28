import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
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

  it('throws BadRequestException when end is not after start', async () => {
    await expect(
      service.create({
        ...validDto,
        weeklyHours: [{ day: 1, start: '13:00', end: '10:00' }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(mockHostModel.create).not.toHaveBeenCalled();
  });

  it('throws BadRequestException when window is shorter than slotMinutes', async () => {
    await expect(
      service.create({
        ...validDto,
        slotMinutes: 60,
        weeklyHours: [{ day: 1, start: '10:00', end: '10:30' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when windows on the same day overlap', async () => {
    await expect(
      service.create({
        ...validDto,
        weeklyHours: [
          { day: 1, start: '10:00', end: '12:00' },
          { day: 1, start: '11:30', end: '13:00' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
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

  it('throws NotFoundException when host does not exist', async () => {
    mockHostModel.findByPk.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toThrow(
      new NotFoundException('Host not found.'),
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
