'use client'

import { Button } from '@/components/ui/button'

export function PrintCertificate() {
  return <Button type="button" variant="outline" className="print:hidden" onClick={()=>window.print()}>Print certificate</Button>
}
