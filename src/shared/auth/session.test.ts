import type { CurrentUser, Role } from '@/shared/api/types'
import { describe, expect, it } from 'vitest'
import { AREA_ROLES, homePath } from './session'

const userWith = (...roles: Role[]) => ({ roles }) as CurrentUser

/** T-00.01, critério 1: depois do login, cada pessoa chega à área do seu papel. */
describe('homePath', () => {
  it.each<[Role, string]>([
    ['AGENCY_ADMIN', '/agency'],
    ['AGENCY_USER', '/agency'],
    ['ADVERTISER_USER', '/brand'],
    ['FLEET_MANAGER', '/fleet'],
    ['FLEET_DRIVER', '/driver'],
    ['INDEPENDENT_DRIVER', '/driver'],
    ['INSTALLER', '/installer'],
    ['PLATFORM_ADMIN', '/admin'],
    ['PLATFORM_OPS', '/admin'],
    ['PLATFORM_FINANCE', '/admin'],
  ])('%s abre %s', (role, path) => {
    expect(homePath(userWith(role))).toBe(path)
  })

  it('cobre todos os papéis da API (UserRole)', () => {
    expect(Object.values(AREA_ROLES).flat().sort()).toEqual(
      [
        'ADVERTISER_USER',
        'AGENCY_ADMIN',
        'AGENCY_USER',
        'FLEET_DRIVER',
        'FLEET_MANAGER',
        'INDEPENDENT_DRIVER',
        'INSTALLER',
        'PLATFORM_ADMIN',
        'PLATFORM_FINANCE',
        'PLATFORM_OPS',
      ].sort(),
    )
  })
})
