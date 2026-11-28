import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DateTime } from 'luxon';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Host } from '../src/hosts/host.model';

interface CreatedHostBody {
  id: string;
}

interface SlotsBody {
  hostId: string;
  date: string;
  timezone: string;
  slots: string[];
}

interface BookingBody {
  id: string;
  hostId: string;
  startAt: string;
  endAt: string;
  guestName: string;
  guestEmail: string;
  status: string;
}

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

function getFutureMondaySlot(
  hour: number,
  minute: number,
): { date: string; utcIso: string } {
  // Always at least 2 weeks ahead (3 Monday boundaries from current week's start).
  const targetLocal = DateTime.now()
    .setZone('Asia/Kolkata')
    .startOf('week')
    .plus({ weeks: 3 })
    .set({ hour, minute, second: 0, millisecond: 0 });

  const date = targetLocal.toISODate();
  const utcIso = targetLocal.toUTC().toISO({ suppressMilliseconds: true });
  if (!date || !utcIso) {
    throw new Error('Failed to compute future Monday slot.');
  }

  return { date, utcIso };
}

describe('Bookings (e2e)', () => {
  let app: INestApplication<App>;
  const createdHostIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (createdHostIds.length > 0) {
      await Host.destroy({ where: { id: createdHostIds } });
    }
    await app.close();
  });

  async function createHost(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/hosts')
      .send({
        name: 'Priya',
        timezone: 'Asia/Kolkata',
        slotMinutes: 30,
        weeklyHours: [
          { day: 1, start: '10:00', end: '13:00' },
          { day: 2, start: '10:00', end: '13:00' },
          { day: 3, start: '10:00', end: '13:00' },
          { day: 4, start: '10:00', end: '13:00' },
          { day: 5, start: '10:00', end: '13:00' },
        ],
      })
      .expect(201);

    const body = response.body as CreatedHostBody;
    createdHostIds.push(body.id);
    return body.id;
  }

  it('UC3: allows only 1 of 10 concurrent bookings for the same slot and removes it from GET slots', async () => {
    const hostId = await createHost();
    const { date, utcIso } = getFutureMondaySlot(10, 0);

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        request(app.getHttpServer())
          .post('/bookings')
          .send({
            hostId,
            start: utcIso,
            guest: {
              name: `Guest ${index}`,
              email: `guest${index}@example.com`,
            },
          }),
      ),
    );

    const created = responses.filter((res) => res.status === 201);
    const conflicts = responses.filter((res) => res.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(9);

    for (const conflict of conflicts) {
      const errorBody = conflict.body as ErrorBody;
      expect(errorBody.error.code).toBe('SLOT_TAKEN');
    }

    const slotsResponse = await request(app.getHttpServer())
      .get(`/hosts/${hostId}/slots`)
      .query({ date })
      .expect(200);

    const slotsBody = slotsResponse.body as SlotsBody;
    expect(slotsBody.slots).not.toContain(utcIso);
    expect(slotsBody.slots).toHaveLength(5);
  });

  it('UC5: cancelling a booking frees the slot so it can be booked again', async () => {
    const hostId = await createHost();
    const { date, utcIso } = getFutureMondaySlot(10, 0);

    const bookRes = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        hostId,
        start: utcIso,
        guest: { name: 'Rahul', email: 'rahul@example.com' },
      })
      .expect(201);

    const booking = bookRes.body as BookingBody;

    const cancelRes = await request(app.getHttpServer())
      .post(`/bookings/${booking.id}/cancel`)
      .expect(200);

    const cancelled = cancelRes.body as BookingBody;
    expect(cancelled.status).toBe('cancelled');

    const slotsRes = await request(app.getHttpServer())
      .get(`/hosts/${hostId}/slots`)
      .query({ date })
      .expect(200);

    const slotsBody = slotsRes.body as SlotsBody;
    expect(slotsBody.slots).toContain(utcIso);
    expect(slotsBody.slots).toHaveLength(6);

    await request(app.getHttpServer())
      .post('/bookings')
      .send({
        hostId,
        start: utcIso,
        guest: { name: 'Anita', email: 'anita@example.com' },
      })
      .expect(201);
  });

  it('UC4: rejects 10:10 IST, 13:00 IST, and past slots with 400 error codes', async () => {
    const hostId = await createHost();
    const tenTenIst = getFutureMondaySlot(10, 10).utcIso;
    const onePmIst = getFutureMondaySlot(13, 0).utcIso;
    const pastSlot = DateTime.now()
      .setZone('Asia/Kolkata')
      .startOf('week')
      .minus({ weeks: 1 })
      .set({ hour: 10, minute: 0, second: 0, millisecond: 0 })
      .toUTC()
      .toISO({ suppressMilliseconds: true });

    const tenTenRes = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        hostId,
        start: tenTenIst,
        guest: { name: 'Guest', email: 'guest@example.com' },
      })
      .expect(400);
    expect((tenTenRes.body as ErrorBody).error.code).toBe('INVALID_SLOT');

    const onePmRes = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        hostId,
        start: onePmIst,
        guest: { name: 'Guest', email: 'guest@example.com' },
      })
      .expect(400);
    expect((onePmRes.body as ErrorBody).error.code).toBe('INVALID_SLOT');

    const pastRes = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        hostId,
        start: pastSlot,
        guest: { name: 'Guest', email: 'guest@example.com' },
      })
      .expect(400);
    expect((pastRes.body as ErrorBody).error.code).toBe('PAST_SLOT');
  });
});
