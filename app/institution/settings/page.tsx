import { CampusAccess } from '@/components/institution/campus-access'
import { BookingHours } from '@/components/institution/booking-hours'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import type { Metadata } from 'next'
import { InstitutionAccountabilitySettings } from '@/components/institution/accountability-settings'
import { loadAccountabilitySettings } from './actions'

export const metadata: Metadata = { title: 'Accountability settings' }

export default async function InstitutionSettingsPage() {
  const { supabase, institution } = await requireInstitutionAdmin()
  const [settings, hours] = await Promise.all([
    loadAccountabilitySettings(),
    supabase.rpc('booking_hours', { p_institution_id: institution.id }),
  ])
  return (
    <div className="space-y-6">
      <CampusAccess campus={institution} />
      <InstitutionAccountabilitySettings initialSettings={settings} />
      <BookingHours initial={hours.data?.[0] ?? null} institution={institution.id} />
    </div>
  )
}
