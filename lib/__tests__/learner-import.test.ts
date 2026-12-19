import { describe, expect, it } from 'vitest'
import { longDate, parseSheet, readDate, readLearners, SAMPLE_CSV } from '../learner-import'

const teams = [{ id: 'a', name: 'U13 A', category: 'junior' }, { id: 's', name: 'Colts', category: 'senior' }, { id: 'j', name: 'Colts', category: 'junior' }]
const read = (text: string) => readLearners(text, teams, '2026-12-16')
const HEAD = 'First name,Surname,Date of birth,Team,Guardian email\n'

describe('parseSheet', () => {
  it('reads commas, South African semicolons, and cells copied from a spreadsheet', () => {
    const want = [['First name', 'Surname'], ['Thabo', 'Dlamini']]
    expect(parseSheet('﻿First name,Surname\r\nThabo,Dlamini\r\n')).toEqual(want)
    expect(parseSheet('First name;Surname\nThabo;Dlamini')).toEqual(want)
    expect(parseSheet('First name\tSurname\nThabo\tDlamini\n')).toEqual(want)
  })
  it('keeps separators, quotes and line breaks inside quotes', () => {
    expect(parseSheet('a,b\n"Smith, jnr","He said ""hi""\nthere"')).toEqual([['a', 'b'], ['Smith, jnr', 'He said "hi" there']])
  })
})

it('reads dates day first, and refuses what is not a date', () => {
  for (const v of ['2012-03-05', '2012/3/5', '5/3/2012', '05-03-2012', '5 Mar 2012', '5 March 2012', '2012-03-05 00:00:00']) expect(readDate(v), v).toBe('2012-03-05')
  for (const v of ['31/2/2012', '3/25/2012', '5/3/12', '40973', 'soon', '5 Foo 2012', '']) expect(readDate(v), v).toBeNull()
  expect(longDate('2012-03-05')).toBe('5 March 2012')
})

describe('readLearners', () => {
  it('finds the columns by their headings, in any order', () => {
    const { rows } = read('Parent e-mail;DOB;Last Name;First Name;Squad\nMum@Home.test;5/3/2014;Dlamini;Thabo;u13a')
    expect(rows).toEqual([{ line: 2, first_name: 'Thabo', last_name: 'Dlamini', date_of_birth: '2014-03-05', team_id: 'a', team_name: 'u13a', guardian_email: 'mum@home.test', problems: [], notes: [] }])
  })
  it('says which headings are missing', () => {
    expect(read('Name,Grade\nThabo,7')).toEqual({ rows: [], missing: ['Surname', 'Date of birth'] })
    expect(read(SAMPLE_CSV)).toEqual({ rows: [], missing: [] })
    expect(read('  \n ')).toEqual({ rows: [], missing: [] })
  })
  it('names every problem of a row', () => {
    const { rows } = read(`${HEAD},,soon,U99,nope\n\nThabo,Dlamini,2030-01-01,,\nGreg,Grown,1990-01-01,U13 A,\n`)
    expect(rows.map((r) => [r.line, r.problems])).toEqual([
      [2, ['No first name', 'No surname', 'Cannot read the date “soon”: use 2012-03-05 or 5/3/2012 (day first)', 'No team called “U99”', '“nope” is not an email address']],
      [4, ['The date of birth cannot be right']],
      [5, ['18 or older: cannot join the junior team U13 A']],
    ])
  })
  it('a team name used twice fits an adult once, a child not', () => {
    const { rows } = read(`${HEAD}Greg,Grown,2008-12-16,Colts,\nThabo,Dlamini,2008-12-17,Colts,m@h.test\n`)
    expect(rows[0]).toMatchObject({ team_id: 's', problems: [], notes: ['18 or older: added as an adult, no guardian needed'] })
    expect(rows[1].problems).toEqual(['More than one team is called “Colts”'])
  })
  it('the same person with two guardian addresses has to be settled first', () => {
    const { rows } = read(`${HEAD}Thabo,Dlamini,2014-03-05,U13 A,a@h.test\nThabo,Dlamini,2014-03-05,,b@h.test\nThabo,Dlamini,2014-03-05,,\n`)
    expect(rows.map((r) => r.problems)).toEqual([[], ['Same person as line 2, with another guardian email: keep one'], []])
  })
  it('notes a missing guardian and a repeated person (in two teams, say)', () => {
    const { rows } = read(`${HEAD}Thabo,Dlamini,2014-03-05,U13 A,\nTHABO,dlamini,5/3/2014,,m@h.test\nThabo,Dlamini,2015-03-05,,m@h.test\n`)
    expect(rows.map((r) => r.notes)).toEqual([['No guardian email: stays protected until you add one'], ['Same person as line 2'], []])
  })
})
