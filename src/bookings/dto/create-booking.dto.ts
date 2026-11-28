import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class GuestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class CreateBookingDto {
  @IsUUID()
  hostId: string;

  @IsISO8601({ strict: true })
  @Matches(/T.*Z$/, {
    message: 'start must be a UTC ISO 8601 timestamp ending with Z',
  })
  start: string;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => GuestDto)
  guest: GuestDto;
}
