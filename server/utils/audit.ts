// audit.ts - write one audit record (PR-4). There is no update or delete function, and the database refuses both.
import type { H3Event } from 'h3'

export interface AuditEntry {
  action: string
  entity: string
  entityId?: string | number | null
  oldValue?: unknown
  newValue?: unknown
  reason?: string | null
}

const asText = (v: unknown) => (v === undefined || v === null ? null : typeof v === 'string' ? v : JSON.stringify(v))

export function audit(event: H3Event | null, entry: AuditEntry, actor?: { id: number, username: string } | null) {
  const who = actor ?? event?.context.user ?? null
  useDb().prepare(`INSERT INTO audit_log (actor_id, actor, action, entity, entity_id, old_value, new_value, reason, request_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(who?.id ?? null, who?.username ?? 'system', entry.action, entry.entity,
      entry.entityId == null ? null : String(entry.entityId), asText(entry.oldValue), asText(entry.newValue),
      entry.reason ?? null, event?.context.requestId ?? null)
}
