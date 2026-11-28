import {
  AllowNull,
  BelongsTo,
  Column,
  DataType,
  Default,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { TABLE_NAMES } from '../constants/table-names';
import { Host } from '../hosts/host.model';

export enum BookingStatus {
  Confirmed = 'confirmed',
  Cancelled = 'cancelled',
}

@Table({ tableName: TABLE_NAMES.BOOKINGS, underscored: true })
export class Booking extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @ForeignKey(() => Host)
  @AllowNull(false)
  @Column(DataType.UUID)
  declare hostId: string;

  @BelongsTo(() => Host)
  declare host?: Host;

  @AllowNull(false)
  @Column(DataType.DATE)
  declare startAt: Date;

  @AllowNull(false)
  @Column(DataType.DATE)
  declare endAt: Date;

  @AllowNull(false)
  @Column(DataType.STRING)
  declare guestName: string;

  @AllowNull(false)
  @Column(DataType.STRING)
  declare guestEmail: string;

  @AllowNull(false)
  @Default(BookingStatus.Confirmed)
  @Column(DataType.STRING)
  declare status: BookingStatus;
}
