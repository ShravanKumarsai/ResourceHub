export function hasCampusName(value: string | null | undefined): value is string {
  const name = value?.trim().replace(/\s+/g, ' ')
  return !!name && !/^(your institution name|institution name pending)$/i.test(name)
}

export function campusName(value: string | null | undefined) {
  return hasCampusName(value) ? value.trim().replace(/\s+/g, ' ') : 'Institution name pending'
}
