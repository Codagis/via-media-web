import { describe, expect, it } from 'vitest'
import type { CatalogExtra } from '@/shared/api/types'
import { categoriesFor, compareCatalog, parseCatalogCsv, setCatalogExtra } from './vehicleCatalog'
import { areaOfWrite, BUILT_IN_ROLES, permsFromRoles, rolesFromPerms, samePerms } from './teamAccess'

describe('lista de modelos em CSV', () => {
  it('lê ";" ou ",", aspas, "sim" e as colunas pelo nome', () => {
    const a = parseCatalogCsv('﻿Marca;Modelo;Standard;Green;Plus;Comfort;Black\r\nToyota;"Corolla; Touring";sim;;;x;\r\n')
    expect(a.errors).toEqual([])
    expect(a.rows).toEqual([{ brand: 'Toyota', model: 'Corolla; Touring', categories: ['STANDARD', 'COMFORT'] }])
    const b = parseCatalogCsv('modelo,marca,green,black\nModel 3,Tesla,1,sim\n')
    expect(b.rows).toEqual([{ brand: 'Tesla', model: 'Model 3', categories: ['GREEN', 'BLACK'] }])
    // Ficheiros antigos, com o ano em cada categoria, contam como "sim".
    expect(parseCatalogCsv('Marca;Modelo;Standard;Premium\nKia;Niro;2016;2018').rows[0].categories).toEqual(['STANDARD', 'COMFORT'])
  })

  it('aponta as linhas com problemas sem parar a leitura', () => {
    const r = parseCatalogCsv('Marca;Modelo;Standard\n;X;sim\nKia;Niro;talvez\nKia;Niro;sim\nKia;Niro;sim\nKia;Ceed;\n')
    expect(r.rows).toHaveLength(1)
    expect(r.errors).toHaveLength(4)
    expect(parseCatalogCsv('Nome;Ano\nX;1').errors[0]).toMatch(/Marca e Modelo/)
  })

  it('compara com a lista atual: novos, mudados, iguais e os que deixaram de vir', () => {
    const current: CatalogExtra[] = [
      { brand: 'Kia', model: 'Niro', categories: ['STANDARD'] },
      { brand: 'Kia', model: 'Ceed', categories: ['STANDARD'] },
      { brand: 'Seat', model: 'Leon', categories: ['STANDARD'] },
    ]
    const diff = compareCatalog(
      [
        { brand: 'kia', model: 'niro', categories: ['STANDARD'] },
        { brand: 'Kia', model: 'Ceed', categories: ['STANDARD', 'COMFORT'] },
        { brand: 'BYD', model: 'Dolphin', categories: ['GREEN'] },
      ],
      current,
    )
    expect(diff.same).toBe(1)
    expect(diff.added.map((x) => x.model)).toEqual(['Dolphin'])
    expect(diff.changed).toEqual([{ row: { brand: 'Kia', model: 'Ceed', categories: ['STANDARD', 'COMFORT'] }, before: ['STANDARD'] }])
    expect(diff.missing.map((x) => x.model)).toEqual(['Leon'])
  })

  it('Comfort e Black dão Premium; com mais de 8 anos o carro já não faz nenhuma', () => {
    const y = new Date().getFullYear()
    setCatalogExtra([
      { brand: 'Teste', model: 'X', categories: ['STANDARD', 'COMFORT', 'BLACK'] },
      { brand: 'Teste', model: 'Y', categories: ['BLACK'] },
    ])
    expect(categoriesFor('Teste', 'X')).toEqual(['STANDARD', 'PREMIUM'])
    expect(categoriesFor('Teste', 'Y', y - 8)).toEqual(['PREMIUM'])
    expect(categoriesFor('Teste', 'X', y - 9)).toEqual([])
    // Guardados antes desta mudança: PREMIUM era o Comfort.
    setCatalogExtra([{ brand: 'Teste', model: 'Z', categories: ['PREMIUM' as never] }])
    expect(categoriesFor('Teste', 'Z')).toEqual(['PREMIUM'])
    setCatalogExtra([])
  })
})

describe('cargos e permissões da equipa', () => {
  it('os cargos de base dão os mesmos acessos de antes', () => {
    const role = (id: string) => BUILT_IN_ROLES.find((r) => r.id === id)!.perms
    expect(rolesFromPerms(role('ops'))).toEqual(['PLATFORM_OPS'])
    expect(rolesFromPerms(role('finance'))).toEqual(['PLATFORM_FINANCE'])
    expect(new Set(rolesFromPerms(role('admin')))).toEqual(new Set(['PLATFORM_ADMIN', 'PLATFORM_OPS', 'PLATFORM_FINANCE']))
    expect(samePerms(permsFromRoles(['PLATFORM_OPS']), role('ops'))).toBe(true)
  })

  it('cada alteração da administração pertence a uma área', () => {
    expect(areaOfWrite('/api/v1/admin/documents/1/decision')).toBe('documents')
    expect(areaOfWrite('/api/v1/finance/batches/1/proof')).toBe('payments')
    expect(areaOfWrite('/api/v1/admin/account-invites', { kind: 'TEAM' })).toBe('team')
    expect(areaOfWrite('/api/v1/admin/account-invites', { kind: 'FLEET' })).toBe('users')
    expect(areaOfWrite('/api/v1/admin/users/1/team-access')).toBe('team')
    expect(areaOfWrite('/api/v1/admin/users/1/status')).toBe('users')
    expect(areaOfWrite('/api/v1/admin/account-alerts')).toBe('problems')
    expect(areaOfWrite('/api/v1/campaigns/1/publish')).toBeNull()
  })
})
