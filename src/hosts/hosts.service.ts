import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { AppException } from '../common/app.exception';
import type { CreateHostDto, WeeklyHoursDto } from './dto/create-host.dto';
import { Host } from './host.model';

interface MinuteWindow {
  day: number;
  start: string;
  end: string;
  startMinutes: number;
  endMinutes: number;
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

@Injectable()
export class HostsService {
  constructor(
    @InjectModel(Host)
    private readonly hostModel: typeof Host,
  ) {}

  async create(dto: CreateHostDto): Promise<Host> {
    this.validateWeeklyHours(dto.weeklyHours, dto.slotMinutes);

    return this.hostModel.create({
      name: dto.name,
      timezone: dto.timezone,
      slotMinutes: dto.slotMinutes,
      weeklyHours: dto.weeklyHours,
    });
  }

  async findOne(id: string): Promise<Host> {
    const host = await this.hostModel.findByPk(id);
    if (!host) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'HOST_NOT_FOUND',
        'Host not found.',
      );
    }
    return host;
  }

  private validateWeeklyHours(
    weeklyHours: WeeklyHoursDto[],
    slotMinutes: number,
  ): void {
    const windowsByDay = new Map<number, MinuteWindow[]>();

    for (const window of weeklyHours) {
      const startMinutes = toMinutes(window.start);
      const endMinutes = toMinutes(window.end);

      if (endMinutes <= startMinutes) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_WORKING_HOURS',
          `Day ${window.day}: end (${window.end}) must be after start (${window.start}).`,
        );
      }

      if (endMinutes - startMinutes < slotMinutes) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_WORKING_HOURS',
          `Day ${window.day}: window ${window.start}-${window.end} must be at least ${slotMinutes} minutes long.`,
        );
      }

      const dayWindows = windowsByDay.get(window.day) ?? [];
      dayWindows.push({
        day: window.day,
        start: window.start,
        end: window.end,
        startMinutes,
        endMinutes,
      });
      windowsByDay.set(window.day, dayWindows);
    }

    for (const [day, dayWindows] of windowsByDay.entries()) {
      this.assertNoOverlaps(day, dayWindows);
    }
  }

  private assertNoOverlaps(day: number, dayWindows: MinuteWindow[]): void {
    const sorted = [...dayWindows].sort(
      (a, b) => a.startMinutes - b.startMinutes,
    );

    for (let i = 1; i < sorted.length; i++) {
      const previous = sorted[i - 1];
      const current = sorted[i];

      // Strict inequality allows back-to-back windows such as 10:00-12:00 and 12:00-13:00.
      if (current.startMinutes < previous.endMinutes) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_WORKING_HOURS',
          `Day ${day}: window ${current.start}-${current.end} overlaps with ${previous.start}-${previous.end}.`,
        );
      }
    }
  }
}
