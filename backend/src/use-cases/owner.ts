import { asOwner, type Db } from '../db'
import type { Workspace } from '../db/schema'
import { ensureWorkspace } from './workspaces'

export type { Workspace }

/** A signed-in person, as the rest of Folyu knows them. `db` reads and writes their own workspace and no other: the database checks that itself. */
export type Owner = { userId: string; workspace: Workspace; who: { userId: string; workspaceId: string }; db: <T>(work: (db: Db) => Promise<T>) => Promise<T> }

export async function ownerOf(user: { id: string; email: string; name: string | null }): Promise<Owner> {
  const workspace = await ensureWorkspace(user)
  return { userId: user.id, workspace, who: { userId: user.id, workspaceId: workspace.id }, db: (work) => asOwner(user.id, work) }
}
