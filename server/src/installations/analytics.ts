import { z } from 'zod';
import type { AuthSession } from '../contracts.js';
import type { Database } from '../db/types.js';
import { requireCurrentActor } from '../security/actor.js';

const date = z.iso.date().refine(value => !value.startsWith('0000'), 'Selecciona una fecha válida.');
export const analyticsRange = z.object({ from: date, to: date }).strict()
  .refine(range => range.from <= range.to, { message: 'Hasta debe ser igual o posterior a Desde.', path: ['to'] });

function bucket() {
  return { closes: 0, onTime: 0, lateSeconds: 0, late: 0, workedSeconds: 0,
    closedJobs: new Set<string>(), workedJobs: new Set<string>() };
}
type Bucket = ReturnType<typeof bucket>;
function summary(row: Bucket) {
  return { closedInstallations: row.closedJobs.size, closedVisits: row.closes, onTime: row.onTime,
    late: row.late, averageLateMinutes: row.late ? Math.round(row.lateSeconds / row.late / 6) / 10 : null,
    workedInstallations: row.workedJobs.size, netWorkMinutes: Math.round(row.workedSeconds / 6) / 10 };
}

// Report local calendar days as a half-open interval, even for a single day.
const bounds = `SELECT $1::date::timestamp AT TIME ZONE 'America/Bogota' AS lo,
  (($2::date + 1)::timestamp AT TIME ZONE 'America/Bogota') AS hi`;

export async function installationAnalytics(db: Database, auth: AuthSession, range: z.infer<typeof analyticsRange>) {
  return db.transaction(async tx => {
    const actor = await requireCurrentActor(tx, auth, ['ADMINMASTER', 'ADMIN_GENERAL', 'ADMIN_INSTALADORES', 'INSTALADOR']);
    const ownId = actor.role === 'INSTALADOR' ? actor.id : null;
    const args = [range.from, range.to, ownId];
    // Each completed visit keeps its schedule and actual participants even if the OT
    // subsequently reopens. Older closures use the assignment and schedule in force at that event.
    const closes = await tx.query<{ installation_id: string; delay_seconds: number | null; participants: string[] }>(`
      WITH bounds AS (${bounds}), closures AS (
        SELECT e.*, coalesce((e.details->>'completedAt')::timestamptz,e.occurred_at) AS ended
        FROM installation_events e, bounds
        WHERE e.action='complete' AND e.occurred_at>=lo
          AND coalesce((e.details->>'completedAt')::timestamptz,e.occurred_at)>=lo
          AND coalesce((e.details->>'completedAt')::timestamptz,e.occurred_at)<hi
      ), visits AS (
        SELECT c.installation_id, c.ended,
          coalesce(c.details->>'scheduledEndAt',(SELECT h.details->>'scheduledEndAt' FROM installation_events h
            WHERE h.installation_id=c.installation_id AND h.action IN ('create','reschedule')
              AND h.occurred_at<=c.occurred_at ORDER BY h.occurred_at DESC,h.id DESC LIMIT 1))::timestamptz AS deadline,
          ARRAY(SELECT jsonb_array_elements_text(c.details->'participantIds') WHERE c.details ? 'participantIds'
            UNION SELECT person->>'userId' FROM jsonb_array_elements((SELECT h.details->'members'
              FROM installation_events h WHERE h.installation_id=c.installation_id AND h.action IN ('create','assign')
                AND h.occurred_at<=c.occurred_at ORDER BY h.occurred_at DESC,h.id DESC LIMIT 1)) person
              WHERE NOT (c.details ? 'participantIds') AND NOT EXISTS (
                SELECT 1 FROM jsonb_array_elements(c.details->'absentMembers') absent
                  WHERE absent->>'userId'=person->>'userId')) AS participants
        FROM closures c
      ) SELECT installation_id, extract(epoch FROM ended-deadline)::float8 AS delay_seconds, participants
          FROM visits WHERE $3::text IS NULL OR $3=ANY(participants)`, args);
    // Query segments that END after the start, including later closures of shifts that
    // crossed the end of the period. Active clocks are bounded by server time.
    const work = await tx.query<{ installation_id: string; person_id: string; seconds: number }>(`
      WITH bounds AS (${bounds}), stopped AS (
        SELECT e.installation_id, part->>'workedById' AS person_id,
          coalesce((part->>'endedAt')::timestamptz,e.occurred_at) AS ended,
          (part->>'elapsedSeconds')::float8 * interval '1 second' AS duration
        FROM installation_events e CROSS JOIN bounds CROSS JOIN LATERAL jsonb_array_elements(e.details->'workSegments') part
        WHERE e.occurred_at>=lo AND e.details ? 'workSegments'
          AND ($3::text IS NULL OR part->>'workedById'=$3)
      ), segments AS (
        SELECT installation_id, person_id, ended-duration AS started, ended FROM stopped
        UNION ALL SELECT m.installation_id,m.user_id::text,m.active_since,statement_timestamp()
        FROM installation_members m WHERE m.is_current AND m.active_since IS NOT NULL
          AND ($3::text IS NULL OR m.user_id=$3::uuid)
      ) SELECT installation_id,person_id,
        sum(extract(epoch FROM least(ended,hi)-greatest(started,lo)))::float8 AS seconds
        FROM segments, bounds WHERE least(ended,hi)>greatest(started,lo)
        GROUP BY installation_id,person_id`, args);

    const people = new Map<string, Bucket>();
    function person(id: string) {
      let stats = people.get(id);
      if (!stats) { stats = bucket(); people.set(id, stats); }
      return stats;
    }
    const total = bucket();
    for (const row of closes.rows) {
      const targets = ownId ? [total] : [total, ...row.participants.map(person)];
      for (const item of targets) {
        item.closedJobs.add(row.installation_id);
        item.closes++;
        if (row.delay_seconds === null) continue;
        if (row.delay_seconds > 0) { item.late++; item.lateSeconds += row.delay_seconds; }
        else item.onTime++;
      }
    }
    for (const row of work.rows) {
      for (const item of ownId ? [total] : [total, person(row.person_id)]) {
        item.workedJobs.add(row.installation_id);
        item.workedSeconds += row.seconds;
      }
    }
    const result = { ...range, totals: summary(total) };
    if (ownId) return result;
    // Keep inactive/reassigned people with activity in the selected period.
    const users = await tx.query<{id: string; name: string}>(`
      SELECT id,name FROM users WHERE (role='INSTALADOR' AND is_active) OR id=ANY($1::uuid[])
      ORDER BY name,id`, [[...people.keys()]]);
    return { ...result, installers: users.rows.map(user =>
      ({ ...user, ...summary(people.get(user.id) ?? bucket()) })) };
  });
}
