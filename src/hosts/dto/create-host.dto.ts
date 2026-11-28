import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { WeeklyHours } from '../host.model';
import { IsIanaTimezone } from '../validators/is-iana-timezone';

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class WeeklyHoursDto implements WeeklyHours {
  @IsInt()
  @Min(1)
  @Max(7)
  day: number;

  @IsString()
  @Matches(TIME_24H_REGEX, {
    message: 'start must be in 24-hour HH:mm format',
  })
  start: string;

  @IsString()
  @Matches(TIME_24H_REGEX, {
    message: 'end must be in 24-hour HH:mm format',
  })
  end: string;
}

export class CreateHostDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsIanaTimezone()
  timezone: string;

  @IsInt()
  @Min(5)
  @Max(240)
  slotMinutes: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => WeeklyHoursDto)
  weeklyHours: WeeklyHoursDto[];
}
