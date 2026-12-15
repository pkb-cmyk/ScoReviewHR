import type postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

export interface CronRunResult {
  job: string;
  processed: number;
  created: number;
}

export async function runCelebrationScanner(sql: Sql, todayIso = new Date().toISOString().slice(0, 10)): Promise<CronRunResult> {
  const employees = await sql`
    SELECT
      e.id, e.company_id, e.first_name, e.last_name,
      e.date_of_birth::text AS dob,
      e.created_at::date::text AS start_date,
      COALESCE(ecs.show_birthday, TRUE) AS show_birthday,
      COALESCE(ecs.show_anniversary, TRUE) AS show_anniversary
    FROM employees e
    LEFT JOIN employee_celebrations_settings ecs ON ecs.employee_id = e.id
    WHERE e.is_active = TRUE
  `;

  const today = new Date(`${todayIso}T00:00:00Z`);
  let created = 0;

  for (const emp of employees) {
    const fullName = `${emp.first_name ?? ""} ${emp.last_name ?? ""}`.trim();
    const checkWindow = (dateStr: string | null, kind: "BirthdayThisWeek" | "AnniversaryThisWeek") => {
      if (!dateStr) return null;
      const parts = String(dateStr).slice(0, 10).split("-").map(Number);
      if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
      const [, m, d] = parts;
      let occ = new Date(Date.UTC(today.getUTCFullYear(), m - 1, d));
      if (occ < today) occ = new Date(Date.UTC(today.getUTCFullYear() + 1, m - 1, d));
      const days = Math.round((occ.getTime() - today.getTime()) / 86_400_000);
      return days >= 0 && days <= 7 ? occ.toISOString().slice(5, 10) : null;
    };

    const events: Array<{ type: "BirthdayThisWeek" | "AnniversaryThisWeek"; mmdd: string }> = [];
    if (emp.show_birthday) {
      const mmdd = checkWindow(emp.dob, "BirthdayThisWeek");
      if (mmdd) events.push({ type: "BirthdayThisWeek", mmdd });
    }
    if (emp.show_anniversary) {
      const mmdd = checkWindow(emp.start_date, "AnniversaryThisWeek");
      if (mmdd) events.push({ type: "AnniversaryThisWeek", mmdd });
    }

    if (events.length === 0) continue;

    const mgrRows = await sql`
      SELECT manager_id FROM reporting_lines
      WHERE company_id = ${emp.company_id} AND employee_id = ${emp.id} AND kind = 'solid'
      LIMIT 1
    `;
    const recipientId = mgrRows[0]?.manager_id ? Number(mgrRows[0].manager_id) : null;
    if (!recipientId) continue;

    for (const ev of events) {
      const inboxId = `cel-${todayIso}-${emp.id}-${ev.type}`;
      const title = ev.type === "BirthdayThisWeek" ? "Upcoming birthday" : "Upcoming work anniversary";
      const body =
        ev.type === "BirthdayThisWeek"
          ? `${fullName} celebrates a birthday on ${ev.mmdd}.`
          : `${fullName} celebrates a work anniversary on ${ev.mmdd}.`;

      const inserted = await sql`
        INSERT INTO notification_inbox (id, company_id, recipient_user_id, context, title, body, deep_link, priority)
        VALUES (${inboxId}, ${emp.company_id}, ${recipientId}, 'MSS', ${title}, ${body}, '/mss/celebrations', 'LOW')
        ON CONFLICT (id) DO NOTHING
        RETURNING id
      `;
      if (inserted.length > 0) created++;
    }
  }

  return { job: "celebration_scanner", processed: employees.length, created };
}

export async function runOverdueApprovalScanner(sql: Sql, todayIso = new Date().toISOString().slice(0, 10)): Promise<CronRunResult> {
  const overdueLeaves = await sql`
    SELECT la.id, la.company_id, la.employee_id, e.first_name, e.last_name
    FROM leave_applications la
    JOIN employees e ON e.id = la.employee_id
    WHERE la.status = 'pending'
      AND la.created_at < NOW() - INTERVAL '48 hours'
    LIMIT 100
  `;

  let created = 0;
  for (const row of overdueLeaves) {
    const mgrRows = await sql`
      SELECT manager_id FROM reporting_lines
      WHERE company_id = ${row.company_id} AND employee_id = ${row.employee_id} AND kind = 'solid'
      LIMIT 1
    `;
    const recipientId = mgrRows[0]?.manager_id ? Number(mgrRows[0].manager_id) : null;
    if (!recipientId) continue;

    const inboxId = `ovd-leave-${row.id}-${todayIso}`;
    const name = `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim();
    const inserted = await sql`
      INSERT INTO notification_inbox (id, company_id, recipient_user_id, context, title, body, deep_link, priority)
      VALUES (
        ${inboxId}, ${row.company_id}, ${recipientId}, 'MSS',
        'Overdue leave approval',
        ${`Leave request for ${name} has been pending for over 48 hours.`},
        '/mss/leave',
        'URGENT'
      )
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `;
    if (inserted.length > 0) created++;
  }

  return { job: "overdue_approval_scanner", processed: overdueLeaves.length, created };
}

export async function runNotificationEscalationChecker(sql: Sql): Promise<CronRunResult> {
  const staleHigh = await sql`
    SELECT id, company_id, recipient_user_id, title
    FROM notification_inbox
    WHERE priority IN ('HIGH', 'URGENT')
      AND read_at IS NULL
      AND dismissed_at IS NULL
      AND created_at < NOW() - INTERVAL '48 hours'
    LIMIT 100
  `;

  let created = 0;
  for (const item of staleHigh) {
    const skipRows = await sql`
      SELECT manager_id FROM reporting_lines
      WHERE company_id = ${item.company_id} AND employee_id = ${item.recipient_user_id} AND kind = 'solid'
      LIMIT 1
    `;
    const skipLevelId = skipRows[0]?.manager_id ? Number(skipRows[0].manager_id) : null;
    if (!skipLevelId) continue;

    const escId = `esc-${item.id}`;
    const inserted = await sql`
      INSERT INTO notification_inbox (id, company_id, recipient_user_id, context, title, body, deep_link, priority)
      VALUES (
        ${escId}, ${item.company_id}, ${skipLevelId}, 'MSS',
        ${`Escalation: ${item.title}`},
        'A high-priority action item has remained unread for 48+ hours and was escalated to you.',
        '/mss/leave',
        'URGENT'
      )
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `;
    if (inserted.length > 0) created++;
  }

  return { job: "notification_escalation_checker", processed: staleHigh.length, created };
}

export async function runNotificationDigestSender(
  sql: Sql,
  mode: "daily" | "weekly",
  todayIso = new Date().toISOString().slice(0, 10)
): Promise<CronRunResult> {
  const unreadSummary = await sql`
    SELECT company_id, recipient_user_id, COUNT(*)::int AS cnt
    FROM notification_inbox
    WHERE read_at IS NULL
      AND dismissed_at IS NULL
      AND priority IN ('LOW', 'NORMAL')
    GROUP BY company_id, recipient_user_id
    LIMIT 200
  `;

  let created = 0;
  for (const row of unreadSummary) {
    const idempKey = `digest-${mode}-${todayIso}-${row.recipient_user_id}`;
    const inboxId = `dig-${mode}-${todayIso}-${row.recipient_user_id}`;
    const inserted = await sql`
      INSERT INTO notification_inbox (id, company_id, recipient_user_id, context, title, body, deep_link, priority)
      VALUES (
        ${inboxId}, ${row.company_id}, ${row.recipient_user_id}, 'ESS',
        ${mode === "daily" ? "Daily summary digest" : "Weekly summary digest"},
        ${`You have ${row.cnt} unread update(s) in your ScoreviewHR inbox.`},
        '/',
        'LOW'
      )
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `;
    if (inserted.length > 0) {
      await sql`
        INSERT INTO notification_deliveries (id, notification_inbox_id, channel, status, attempt_count, last_attempt_at, idempotency_key)
        VALUES (${`del-${inboxId}`}, ${inboxId}, 'IN_APP', 'SENT', 1, NOW(), ${idempKey})
        ON CONFLICT (idempotency_key) DO NOTHING
      `;
      created++;
    }
  }

  return { job: `notification_digest_sender_${mode}`, processed: unreadSummary.length, created };
}

export async function dispatchCronTrigger(cron: string, sql: Sql): Promise<CronRunResult[]> {
  const results: CronRunResult[] = [];
  if (cron === "0 * * * *") {
    results.push(await runOverdueApprovalScanner(sql));
    results.push(await runNotificationEscalationChecker(sql));
  } else if (cron === "0 6 * * *") {
    results.push(await runCelebrationScanner(sql));
  } else if (cron === "0 8 * * *") {
    results.push(await runNotificationDigestSender(sql, "daily"));
  } else if (cron === "0 9 * * 1") {
    results.push(await runNotificationDigestSender(sql, "weekly"));
  } else {
    results.push(await runOverdueApprovalScanner(sql));
  }
  return results;
}

/** The four schedules, in the order a single hourly trigger runs them. */
export const CONSOLIDATED_SCHEDULES = Object.freeze(["0 * * * *", "0 6 * * *", "0 8 * * *", "0 9 * * 1"]);

/**
 * Which schedules are due at `when` (UTC) when one hourly trigger stands in for all four. Used by client instances on an account that cannot
 * spare four cron triggers (the Workers Free plan allows five per account).
 */
export function consolidatedSchedulesDue(when: Date): string[] {
  const hour = when.getUTCHours();
  const due = ["0 * * * *"];
  if (hour === 6) due.push("0 6 * * *");
  if (hour === 8) due.push("0 8 * * *");
  if (hour === 9 && when.getUTCDay() === 1) due.push("0 9 * * 1");
  return due;
}

/** Runs every schedule due at `when`, one after another, so a failure in one does not skip the rest. */
export async function dispatchConsolidated(when: Date, sql: Sql): Promise<CronRunResult[]> {
  const results: CronRunResult[] = [];
  for (const cron of consolidatedSchedulesDue(when)) {
    try {
      results.push(...(await dispatchCronTrigger(cron, sql)));
    } catch (err) {
      console.error(`[hr-jobs] consolidated schedule ${cron} failed:`, err instanceof Error ? err.message : String(err));
    }
  }
  return results;
}
