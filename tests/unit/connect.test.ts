import { expect, it } from 'vitest'
import { openClient } from '../../backend/src/db/connect'

it('insists on encryption for any database that isn’t on this machine', () => {
  expect(openClient('postgres://postgres.abc:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres').options.ssl).toBe('require')
  expect(openClient('postgres://postgres:postgres@127.0.0.1:5432/folyu').options.ssl).toBe(false)
  expect(openClient('postgres://postgres:postgres@localhost:5432/folyu').options.ssl).toBe(false)
})
