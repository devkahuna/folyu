import type { Db } from '../db'
import { schema } from '../db'
import type { Actor } from '../db/schema'

/** Who did what, and when. Every change an owner, a client or the Dial makes goes through here. */
export type Act =
  | 'workspace_created' | 'settings_changed' | 'went_live' | 'test_mode_on' | 'stripe_connected' | 'stripe_disconnected' | 'first_sync'
  | 'message_approved' | 'message_queued_by_dial' | 'message_taken_back' | 'message_sent' | 'message_aborted' | 'message_edited' | 'message_rewritten' | 'message_skipped' | 'message_snoozed' | 'message_back_to_draft'
  | 'threat_kept' | 'test_sent' | 'client_changed' | 'dial_turned' | 'auto_accepted' | 'auto_declined' | 'address_stopped' | 'address_allowed'
  | 'client_promised' | 'client_wants_paperwork' | 'client_has_problem' | 'client_replied' | 'client_stopped' | 'answer_handled' | 'promise_missed' | 'sequence_step_chosen' | 'invoice_paid' | 'data_exported'

export function audit(db: Db, entry: { workspaceId: string; actor: Actor; userId?: string | null; action: Act; entity: string; entityId?: string | null; details?: Record<string, unknown> }) {
  return db.insert(schema.auditLog).values({ workspaceId: entry.workspaceId, actor: entry.actor, actorUserId: entry.userId ?? null, action: entry.action, entity: entry.entity, entityId: entry.entityId ?? null, details: entry.details ?? {} })
}

/** The measures in PRD §16. Numbers and names of things, never a person's words. */
export type Measure =
  | 'signed_up' | 'stripe_connected' | 'setup_done' | 'first_approval' | 'went_live' | 'approved' | 'sent' | 'edited' | 'skipped' | 'inbox_minutes'
  | 'page_opened' | 'page_answer' | 'pay_pressed' | 'reply' | 'stop' | 'bounced' | 'complained' | 'send_failed' | 'aborted' | 'paid' | 'promise_kept' | 'promise_missed' | 'subscribed' | 'plan_ended'

export const measure = (db: Db, workspaceId: string, name: Measure, props: Record<string, unknown> = {}) => db.insert(schema.event).values({ workspaceId, name, props })
