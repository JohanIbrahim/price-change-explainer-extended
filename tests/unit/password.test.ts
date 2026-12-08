import { describe, expect, it } from 'vitest'
import { passwordProblem } from '../../server/utils/auth'

describe('password rule', () => {
  it('refuses short, letter-only or name-containing passwords', () => {
    expect(passwordProblem('short1')).toMatch(/12 characters/)
    expect(passwordProblem('onlylettershere')).toMatch(/number/)
    expect(passwordProblem('alice-is-great-1', 'alice')).toMatch(/user name/)
  })
  it('accepts a long password with letters and a number', () => {
    expect(passwordProblem('correct horse 42 battery', 'bob')).toBeNull()
  })
})
