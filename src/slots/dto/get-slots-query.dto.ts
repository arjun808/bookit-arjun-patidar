import { registerDecorator, type ValidationOptions } from 'class-validator';
import { DateTime } from 'luxon';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function IsCalendarDate(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isCalendarDate',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return (
            typeof value === 'string' &&
            ISO_DATE_REGEX.test(value) &&
            DateTime.fromISO(value, { zone: 'utc' }).isValid
          );
        },
        defaultMessage(): string {
          return 'date must be a valid date in YYYY-MM-DD format';
        },
      },
    });
  };
}

export class GetSlotsQueryDto {
  @IsCalendarDate()
  date: string;
}
