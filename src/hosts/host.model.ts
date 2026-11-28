import {
  AllowNull,
  Column,
  DataType,
  Default,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { TABLE_NAMES } from '../constants/table-names';

export interface WeeklyHours {
  day: number;
  start: string;
  end: string;
}

@Table({ tableName: TABLE_NAMES.HOSTS, underscored: true })
export class Host extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @AllowNull(false)
  @Column(DataType.STRING)
  declare name: string;

  @AllowNull(false)
  @Column(DataType.STRING)
  declare timezone: string;

  @AllowNull(false)
  @Column(DataType.INTEGER)
  declare slotMinutes: number;

  @AllowNull(false)
  @Column(DataType.JSONB)
  declare weeklyHours: WeeklyHours[];
}
