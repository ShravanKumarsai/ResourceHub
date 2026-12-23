import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_PROJECTS, projectName, readProjects } from './project-lists.ts'
import { shortlistIds, shortlistHref } from './resource-id.ts'

const id = '2e06582d-d9a1-4df0-b8bb-0566dcd51019'
const project = {name: 'Materials', ids: [id]}
test('project lists only retain bounded names and validated public identifiers', () => {
  const projects = readProjects(JSON.stringify([
    {...project, name: '  Materials   ', secret: 'discard'},
    {...project, name: 'materials'},
    {...project, name: 'Bad ID', ids: [id, 'bad']},
    {...project, name: 'Not IDs', ids: {}}, null,
  ]), shortlistIds)
  assert.deepEqual(projects, [project])
  assert.equal(shortlistHref(projects[0].ids), '/explore/compare?item=' + id)
  assert.equal(projectName('a'.repeat(61)), '')
  assert.equal(projectName('  '), '')
  assert.equal(projectName('a\u202eb'), '')
})
test('corrupted and oversized project data does not cause unbounded reads', () => {
  assert.deepEqual(readProjects('invalid', shortlistIds), [])
  const many = Array.from({length: 60}, (_, i) => ({...project, name: String(i)}))
  assert.equal(readProjects(JSON.stringify(many), shortlistIds).length, MAX_PROJECTS)
})
