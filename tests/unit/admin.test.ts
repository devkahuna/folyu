import { afterEach, describe, expect, it } from 'vitest'
import { adminEmails, isAdminEmail } from '../../backend/src/lib/env'

const original = process.env.ADMIN_EMAILS
afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_EMAILS
  else process.env.ADMIN_EMAILS = original
})

describe('who may open the admin view', () => {
  it('reads a comma-separated list, trimmed and lower-cased', () => {
    process.env.ADMIN_EMAILS = ' Admin@GetFolyu.xyz , maya@fieldwork.example '
    expect(adminEmails()).toEqual(['admin@getfolyu.xyz', 'maya@fieldwork.example'])
    expect(isAdminEmail('ADMIN@GETFOLYU.XYZ')).toBe(true)
    expect(isAdminEmail('maya@fieldwork.example')).toBe(true)
  })

  it('is closed when nothing is set', () => {
    delete process.env.ADMIN_EMAILS
    expect(adminEmails()).toEqual([])
    expect(isAdminEmail('admin@getfolyu.xyz')).toBe(false)
  })

  it('never matches a different address that only contains the admin address', () => {
    process.env.ADMIN_EMAILS = 'admin@getfolyu.xyz'
    expect(isAdminEmail('admin@getfolyu.xyz.example')).toBe(false)
    expect(isAdminEmail('not-admin@getfolyu.xyz')).toBe(false)
  })
})
