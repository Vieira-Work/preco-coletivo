// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { parseNfcePage } from './parse'

// Prova que parseNfcePage (via node-html-parser) é usável no cliente: roda sob
// um ambiente de navegador (happy-dom), não só no Node do servidor.
const fixtureHtml = readFileSync(
  join(import.meta.dirname, '../../spike/fixtures/35261003843785000233652020000916541001718311.html'),
  'utf8',
)

describe('parseNfcePage em ambiente de navegador', () => {
  it('roda sob happy-dom e parseia a chave', () => {
    expect(typeof globalThis.window).toBe('object') // confirma ambiente DOM
    expect(parseNfcePage(fixtureHtml).chaveAcesso).toMatch(/^\d{44}$/)
  })
})
