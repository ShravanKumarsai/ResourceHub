import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFilters, catalogueQuery, interpretSearch, catalogueHref} from './catalogue.ts'

const filters = s => readFilters(new URLSearchParams(s))

test('task-oriented search accepts natural phrasing and supports literal lookups', () => {
  assert.equal(interpretSearch(filters('q=I+need+a+machine+for+cutting+metal')).q, 'cutting metal')
  const intent = interpretSearch(filters('q=Find+me+an+available+laser+cutter'))
  assert.equal(intent.q, 'laser cutter')
  assert.deepEqual(intent.availability, ['available'])
  assert.equal(interpretSearch(filters('q=show+me+free+labs')).cost, 'free')
  assert.equal(interpretSearch(filters('q=%22Free+Labs%22')).q, 'Free Labs')
  assert.equal(interpretSearch(filters('q=freezer+monitor')).cost, 'any')
})

test('catalogue links preserve filters, exclude unrelated query parameters and cap long requests', () => {
  const parsed = filters('q=Robotics&category=robot&category=robot&institution=Example&sort=price&page=2&redirect=external')
  assert.equal(catalogueHref('/explore', catalogueQuery(parsed)), '/explore?q=Robotics&category=robot&institution=Example&sort=price&page=2')
  assert.equal(filters('q=' + 'a'.repeat(400)).q.length, 160)
  assert.equal(filters('page=1000000000').page, 1)
  assert.deepEqual(filters('availability=invalid').availability, [])
})

import {shortlistIds, shortlistHref} from './resource-id.ts'

test('shared shortlists accept only distinct inventory identifiers and cap the request at four', () => {
  const id = '2e06582d-d9a1-4df0-b8bb-0566dcd51019'
  assert.deepEqual(shortlistIds([id,id.toUpperCase()]), [id])
  assert.deepEqual(shortlistIds(Array(5).fill(id)), [])
  assert.deepEqual(shortlistIds([id, 'bad input']), [])
  assert.equal(shortlistHref([id]), '/explore/compare?item='+id)
})

import {plannedTimes} from './catalogue.ts'
test('time filters preserve duration and offer the checked interval without account information', () => {
  const f = filters('date=2028-02-29&start=10:30&minutes=120&until=13:00&user=private')
  assert.deepEqual(filters(catalogueQuery(f)),f)
  assert.equal(plannedTimes(f).get('end'),'12:30')
  assert.equal(plannedTimes(f,{kind:'nearby',start:'13:30',end:'15:30'}).get('start'),'13:30')
  assert.equal(catalogueQuery(filters('date=2027-02-29&start=26:99&minutes=-5')),'')
})

test('eligible access and date survive mobile and shared catalogue links', () => {
  const parsed = filters('access=mine&access=partner&access=training&access=researchers&access=unknown&date=2027-07-17')
  assert.deepEqual(parsed.access, ['mine','partner','training','researchers'])
  assert.deepEqual(filters(catalogueQuery(parsed)), parsed)
})
