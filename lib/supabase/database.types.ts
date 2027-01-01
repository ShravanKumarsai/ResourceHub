export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type InspectionFields = {
  repair_started_at: string | null
  repair_started_by: string | null
  repair_finished_at: string | null
  repair_finished_by: string | null
  repair_summary: string | null
  checkout_verified_at: string | null
  checkout_verified_by: string | null
  checkout_rating: string | null
  checkout_notes: string | null
  return_confirmed_at: string | null
  return_confirmed_by: string | null
  return_rating: string | null
  return_notes: string | null
}

type Table<Row, Insert, Update> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

type Institution = {
  staff_mfa_required: boolean
  support_email: string | null
  review_days: number | null
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
  updated_at: string
}

type Membership = {
  id: string
  institution_id: string
  user_id: string | null
  status: string
  requested_role: string | null
  requested_at: string
  reviewed_at: string | null
  reviewed_by: string | null
  verified_at: string | null
  verified_by: string | null
  created_at: string
  updated_at: string
}

type MembershipInsert = Partial<
  Omit<Membership, 'id' | 'requested_at' | 'created_at' | 'updated_at'>
> & {
  id?: string
  institution_id?: string
  user_id?: string | null
  status?: string
  requested_role?: string | null
  requested_at?: string
  reviewed_at?: string | null
  reviewed_by?: string | null
  verified_at?: string | null
  verified_by?: string | null
  created_at?: string
  updated_at?: string
}

type Resource = {
  under_repair: boolean
  id: string
  institution_id: string
  owner_membership_id: string
  owner_user_id: string
  owner_name: string
  name: string
  category: string
  location: string
  description: string
  image_path: string | null
  specifications: Json
  highlights: string[]
  availability: string
  hourly_rate: number
  max_duration_hours: number
  approval_mode: string
  eligibility: string[]
  training: string[]
  safety: string[]
  use_cases: string[]
  instructions: string[]
  listed: boolean
  archived_at: string | null
  created_at: string
  updated_at: string
}

type ResourceInsert = Omit<
  Resource,
  'under_repair' | 'id' | 'owner_name' | 'created_at' | 'updated_at' | 'archived_at'
> & {
  id?: string
  owner_name?: string
  image_path?: string | null
  specifications?: Json
  highlights?: string[]
  availability?: string
  hourly_rate?: number
  max_duration_hours?: number
  approval_mode?: string
  eligibility?: string[]
  training?: string[]
  safety?: string[]
  use_cases?: string[]
  instructions?: string[]
  listed?: boolean
  archived_at?: string | null
}

export type Database = {
  public: {
    Tables: {
      account_requests: Table<
        { id: string; membership_id: string; kind: string; status: string; created_at: string; updated_at: string },
        { membership_id: string; kind: 'correction' | 'removal' },
        { status: 'reviewing' | 'on_hold' | 'closed' }
      >
      institutions: Table<
        Institution,
        Omit<Institution, 'id' | 'created_at' | 'updated_at' | 'staff_mfa_required' | 'support_email' | 'review_days'> & {
          staff_mfa_required?: boolean
          support_email?: string | null
          review_days?: number | null
          id?: string
          created_at?: string
          updated_at?: string
        },
        Partial<Institution>
      >
      profiles: Table<
        { id: string; display_name: string | null; title: string | null; department: string | null; created_at: string; updated_at: string },
        { id: string; display_name?: string | null; title?: string | null; department?: string | null; created_at?: string; updated_at?: string },
        Partial<{ display_name: string | null; title: string | null; department: string | null; updated_at: string }>
      >
      institution_memberships: Table<
        Membership,
        MembershipInsert,
        Partial<Membership>
      >
      institution_membership_roles: Table<
        { membership_id: string; role: string; granted_at: string; granted_by: string | null },
        { membership_id: string; role: string; granted_at?: string; granted_by?: string | null },
        Partial<{ membership_id: string; role: string; granted_at: string; granted_by: string | null }>
      >
      institution_membership_events: Table<
        {
          id: string
          membership_id: string | null
          institution_id: string
          actor_id: string | null
          from_status: string | null
          to_status: string
          from_roles: string[]
          to_roles: string[]
          created_at: string
          action: string
          actor_kind: string
          actor_principal: string | null
        },
        {
          id?: string
          membership_id?: string | null
          institution_id: string
          actor_id?: string | null
          from_status?: string | null
          to_status: string
          from_roles?: string[]
          to_roles?: string[]
          created_at?: string
          action?: string
          actor_kind?: string
          actor_principal?: string | null
        },
        Partial<{
          membership_id: string | null
          institution_id: string
          actor_id: string | null
          from_status: string | null
          to_status: string
          from_roles: string[]
          to_roles: string[]
          created_at: string
          action: string
          actor_kind: string
          actor_principal: string | null
        }>
      >
      resources: Table<Resource, ResourceInsert, Partial<ResourceInsert>>
      resource_favorites: Table<
        { user_id: string; resource_id: string; created_at: string },
        { user_id: string; resource_id: string; created_at?: string },
        Partial<{ user_id: string; resource_id: string; created_at: string }>
      >
      bookings: Table<
        { repair_attempts: string[]; repair_backups: { start: string; end: string }[]; auto_move_rate: number | null; repair_move_result: string | null; disrupted_at: string | null; preferred_start: string | null; preferred_end: string | null; replaces_booking_id: string | null; id: string; institution_id: string; resource_id: string; requester_membership_id: string; requester_user_id: string; starts_at: string; ends_at: string; purpose: string; status: string; decision_note: string | null; reviewed_by: string | null; reviewed_at: string | null; cancelled_at: string | null; created_at: string; updated_at: string },
        { id?: string; institution_id: string; resource_id: string; requester_membership_id: string; requester_user_id: string; starts_at: string; ends_at: string; purpose: string; status?: string; decision_note?: string | null; reviewed_by?: string | null; reviewed_at?: string | null; cancelled_at?: string | null; created_at?: string; updated_at?: string },
        Partial<{ institution_id: string; resource_id: string; requester_membership_id: string; requester_user_id: string; starts_at: string; ends_at: string; purpose: string; status: string; decision_note: string | null; reviewed_by: string | null; reviewed_at: string | null; cancelled_at: string | null; updated_at: string }>
      >
      condition_reports: Table<
        { id: string; booking_id: string; phase: string; rating: string; notes: string; checklist: string[]; recorded_by: string; recorded_at: string; evidence_paths: string[] },
        { id?: string; booking_id: string; phase: string; rating: string; notes?: string; checklist: string[]; recorded_by: string; recorded_at?: string; evidence_paths?: string[] },
        Partial<{ booking_id: string; phase: string; rating: string; notes: string; checklist: string[]; recorded_by: string; recorded_at: string; evidence_paths: string[] }>
      >
      service_notes: Table<{ id: string; booking_id: string; resource_id: string; actor: string; stage: string; summary: string; staff_note: string; created_at: string; next_update: string | null; asset_name: string; needs_review: boolean }, never, never>
      handover_records: Table<
        InspectionFields & { id: string; booking_id: string; institution_id: string; resource_id: string; student_user_id: string; check_out_report_id: string; check_in_report_id: string | null; checked_out_at: string; checked_in_at: string | null; check_in_deadline: string; timezone: string; returned_on_time: boolean | null; student_comments: string; created_at: string; updated_at: string },
        Partial<InspectionFields> & { id?: string; booking_id: string; institution_id: string; resource_id: string; student_user_id: string; check_out_report_id: string; check_in_report_id?: string | null; checked_out_at?: string; checked_in_at?: string | null; check_in_deadline: string; timezone?: string; returned_on_time?: boolean | null; student_comments?: string; created_at?: string; updated_at?: string },
        Partial<InspectionFields & { check_in_report_id: string | null; checked_in_at: string | null; check_in_deadline: string; timezone: string; returned_on_time: boolean | null; student_comments: string; updated_at: string }>
      >
      late_return_flags: Table<
        { id: string; booking_id: string; institution_id: string; resource_id: string; student_user_id: string; scheduled_deadline: string; flagged_at: string; detected_by: string | null },
        { id?: string; booking_id: string; institution_id: string; resource_id: string; student_user_id: string; scheduled_deadline: string; flagged_at?: string; detected_by?: string | null },
        Partial<{ scheduled_deadline: string }>
      >
      incidents: Table<
        { id: string; institution_id: string; resource_id: string; booking_id: string | null; reporter_membership_id: string; reporter_user_id: string; severity: string; status: string; title: string; description: string; evidence_paths: string[]; created_at: string; updated_at: string },
        { id?: string; institution_id: string; resource_id: string; booking_id?: string | null; reporter_membership_id: string; reporter_user_id: string; severity: string; status?: string; title: string; description: string; evidence_paths?: string[]; created_at?: string; updated_at?: string },
        Partial<{ institution_id: string; resource_id: string; booking_id: string | null; reporter_membership_id: string; reporter_user_id: string; severity: string; status: string; title: string; description: string; evidence_paths: string[]; updated_at: string }>
      >
      incident_events: Table<
        { id: string; incident_id: string; institution_id: string; actor_id: string | null; from_status: string | null; to_status: string; note: string; created_at: string },
        { id?: string; incident_id: string; institution_id: string; actor_id?: string | null; from_status?: string | null; to_status: string; note?: string; created_at?: string },
        Partial<{ incident_id: string; institution_id: string; actor_id: string | null; from_status: string | null; to_status: string; note: string; created_at: string }>
      >
      waiting_list_entries: Table<
        { id: string; institution_id: string; resource_id: string; requester_membership_id: string; requester_user_id: string; starts_at: string; ends_at: string; status: string; created_at: string; updated_at: string; offer_expires_at: string | null },
        { id?: string; institution_id: string; resource_id: string; requester_membership_id: string; requester_user_id: string; starts_at: string; ends_at: string; status?: string; created_at?: string; updated_at?: string; offer_expires_at?: string | null },
        Partial<{ institution_id: string; resource_id: string; requester_membership_id: string; requester_user_id: string; starts_at: string; ends_at: string; status: string; updated_at: string; offer_expires_at: string | null }>
      >
      activity_events: Table<
        { id: string; institution_id: string; actor_id: string | null; resource_id: string | null; booking_id: string | null; incident_id: string | null; event_type: string; summary: string; metadata: Json; created_at: string },
        { id?: string; institution_id: string; actor_id?: string | null; resource_id?: string | null; booking_id?: string | null; incident_id?: string | null; event_type: string; summary: string; metadata?: Json; created_at?: string },
        Partial<{ institution_id: string; actor_id: string | null; resource_id: string | null; booking_id: string | null; incident_id: string | null; event_type: string; summary: string; metadata: Json; created_at: string }>
      >
      notifications: Table<
        { id: string; recipient_id: string; institution_id: string; activity_event_id: string | null; title: string; body: string; details: Json; dedupe_key: string | null; created_at: string; read_at: string | null },
        { id?: string; recipient_id: string; institution_id: string; activity_event_id?: string | null; title: string; body: string; details?: Json; dedupe_key?: string | null; created_at?: string; read_at?: string | null },
        Partial<{ recipient_id: string; institution_id: string; activity_event_id: string | null; title: string; body: string; details: Json; dedupe_key: string | null; read_at: string }>
      >
      notification_preferences: Table<
        { user_id: string; email_enabled: boolean; push_enabled: boolean; updated_at: string },
        { user_id: string; email_enabled?: boolean; push_enabled?: boolean; updated_at?: string },
        Partial<{ email_enabled: boolean; push_enabled: boolean; updated_at: string }>
      >
      notification_push_subscriptions: Table<
        { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; created_at: string; updated_at: string },
        { id?: string; user_id: string; endpoint: string; p256dh: string; auth: string; created_at?: string; updated_at?: string },
        Partial<{ user_id: string; endpoint: string; p256dh: string; auth: string; updated_at: string }>
      >
      notification_delivery_jobs: Table<
        { id: string; notification_id: string; recipient_id: string; channel: string; status: string; attempts: number; next_attempt_at: string; locked_until: string | null; last_error: string | null; provider_message_id: string | null; provider_event: string | null; provider_event_at: string | null; created_at: string; delivered_at: string | null },
        { id?: string; notification_id: string; recipient_id: string; channel: string; status?: string; attempts?: number; next_attempt_at?: string; locked_until?: string | null; last_error?: string | null; provider_message_id?: string | null; provider_event?: string | null; provider_event_at?: string | null; created_at?: string; delivered_at?: string | null },
        Partial<{ status: string; attempts: number; next_attempt_at: string; locked_until: string | null; last_error: string | null; provider_message_id: string | null; provider_event: string | null; provider_event_at: string | null; delivered_at: string | null }>
      >
    }
    Views: Record<string, never>
    Functions: {
      session_planner: { Args: { p_action: string; p_data: Json }; Returns: Json }
      booking_pilot: { Args: { p_action: string; p_data: Json }; Returns: Json }
      booking_intent: { Args: { p_action: string; p_data: Json }; Returns: Json }
      save_personal_draft: { Args: { p_data: Json; p_version: string | null }; Returns: string }
      support_snapshot: { Args: { p_data: Json }; Returns: Json }
      support_action: { Args: { p_action: string; p_data: Json }; Returns: Json }
      campus_sso: { Args: { p_domain: string; p_provider: string | null }; Returns: boolean }
      semester: { Args: { p_action: string; p_data: Json }; Returns: Json }
      ops_signal: { Args: { p_event: string }; Returns: boolean }
      operations_health: { Args: Record<never, never>; Returns: Json }
      today_agenda: { Args: Record<never, never>; Returns: Json }
      project_notebook: { Args: { p_action: string; p_data: Json }; Returns: Json }
      research_hub: { Args: { p_action: string; p_data: Json }; Returns: Json }
      lab_operations: { Args: { p_action: string; p_data: Json }; Returns: Json }
      case_workflow: { Args: { p_action: string; p_data: Json }; Returns: Json }
      pilot_admin: { Args: { p_action: string; p_data: Json }; Returns: Json }
      scan_evidence: { Args: { p_action: string; p_data: Json }; Returns: Json }
      case_expiry_reminders: { Args: Record<never, never>; Returns: number }
      campus_access: { Args: { p_action: string; p_data: Json }; Returns: Json }
      booking_workspace: { Args: {p_manager:boolean; p_status:string; p_period:string; p_search:string; p_after:Json}; Returns: Json }
      booking_choice_preview: { Args: {p_resource_id:string; p_starts:string[]; p_ends:string[]}; Returns: {slot:number;state:string;cleared:boolean;expiry:string|null;repair:boolean}[] }
      cancel_weekly_remaining: { Args: {p_series:string}; Returns:number }
      watch_repair_slot: { Args: {p_booking_id:string; p_choice:number}; Returns:string }
      set_booking_calendar: { Args: {p_enable:boolean}; Returns:string|null }
      booking_calendar_feed: { Args: {p_token:string}; Returns:Json }
      delete_owned_resource: { Args: { p_resource_id: string }; Returns: string[] }
      training_tasks: { Args: { p_manager: boolean }; Returns: { resource_id: string; title: string; action_needed: string }[] }
      search_resource_catalogue: { Args: { filters: Json }; Returns: Json }
      campus_review_counts: { Args: { p_campus: string }; Returns: Json }
      catalogue_fit: { Args: { p_resource: string; p_day: string | null; p_from: string | null; p_until: string | null; p_minutes: number }; Returns: Json }
      catalogue_window: { Args: { p_resource: string; p_day: string; p_from: string | null; p_until: string | null; p_minutes: number }; Returns: Json }
      equipment_operations: { Args: { p_id: string; p_action?: string; p_payload?: Json }; Returns: Json }
      process_waiting_list_expiry: { Args: Record<PropertyKey, never>; Returns: number }
      booking_hours: { Args: { p_institution_id: string }; Returns: {opening_hour: number; closing_hour: number; step_minutes: number; hold_minutes: number}[] }
      set_booking_hours: { Args: { p_institution_id: string; p_open: number; p_close: number; p_step: number; p_hold: number }; Returns: undefined }
      resource_week_schedule: {
        Args: { p_resource_id: string; p_start?: string }
        Returns: {
          day: string; today: string; zone: string
          periods: { step?: number; state: 'Confirmed' | 'Pending' | 'Open' | 'Maintenance' | 'Held' | 'Your offer'; start: string; end: string }[]
        }[]
      }
      resource_day_slots: {
        Args: { p_resource_id: string; p_day?: string }
        Returns: { zone: string; day: string; today: string; label: string; end_label: string; starts_at: string; ends_at: string; state: string }[]
      }
      repair_alternatives: {
        Args: { p_booking_id: string }
        Returns: { resource_id: string; name: string; category: string; location: string; hourly_rate: number; approval_mode: string; same_time: boolean; same_category: boolean; max_hours: number; training_required: boolean }[]
      }
      set_ranked_repair_preferences: {
        Args: { p_booking_id: string; p_starts: string[]; p_ends: string[]; p_automatic: boolean; p_rate: number | null }
        Returns: undefined
      }
      set_repair_preference: {
        Args: { p_booking_id: string; p_start: string | null; p_end: string | null; p_automatic: boolean; p_rate: number | null }
        Returns: undefined
      }
      save_repair_preference: {
        Args: { p_booking_id: string; p_start: string | null; p_end: string | null }
        Returns: undefined
      }
      repair_update: { Args: { p_booking: string; p_state: string; p_update: string; p_due: string | null; p_private: string }; Returns: undefined }
      collection_desk: { Args: { p_action: string; p_booking?: string; p_reference?: string }; Returns: Json }
      assign_collection_shift: { Args: { p_resource: string; p_membership: string | null; p_until: string | null }; Returns: undefined }
      appeal_booking: { Args: { p_booking_id: string; p_reason: string }; Returns: undefined }
      reschedule_resource_booking_once: { Args: { p_key: string; p_booking_id: string; p_resource_id: string; p_starts_at: string; p_ends_at: string; p_purpose: string }; Returns: string }
      reschedule_resource_booking: { Args: { p_booking_id: string; p_resource_id: string; p_starts_at: string; p_ends_at: string; p_purpose: string }; Returns: string }
      request_weekly_sessions: { Args: {p_resource_id: string; p_starts_at: string; p_ends_at: string; p_purpose: string; p_keys: string[]}; Returns: string }
      request_resource_booking: { Args: { p_resource_id: string; p_starts_at: string; p_ends_at: string; p_purpose: string; p_idempotency_key?: string }; Returns: string }
      get_institution_reservation_limits: { Args: { p_institution_id: string }; Returns: { max_active_reservations_per_user: number; max_concurrent_resources_per_user: number }[] }
      set_institution_reservation_limits: { Args: { p_institution_id: string; p_max_active_reservations: number; p_max_concurrent_resources: number }; Returns: undefined }
      review_resource_booking: { Args: { p_booking_id: string; p_decision: string; p_note?: string | null }; Returns: undefined }
      withdraw_booking_move: { Args: { p_booking_id: string }; Returns: undefined }
      cancel_resource_booking: { Args: { p_booking_id: string }; Returns: undefined }
      manage_return_repair: { Args: { p_booking_id: string; p_action: string; p_notes: string; p_safety_checked: boolean }; Returns: boolean }
      review_resource_handover: { Args: { p_booking_id: string; p_phase: string; p_rating: string; p_notes: string }; Returns: string }
      record_booking_condition_report: { Args: { p_booking_id: string; p_phase: string; p_rating: string; p_notes: string; p_checklist: string[]; p_evidence_paths: string[] }; Returns: string }
      process_overdue_handover_flags: { Args: { p_limit?: number }; Returns: number }
      set_institution_accountability_settings: { Args: { p_institution_id: string; p_late_flag_threshold: number; p_max_usage_duration_minutes: number | null; p_timezone: string }; Returns: undefined }
      get_institution_accountability_settings: { Args: { p_institution_id: string }; Returns: { late_flag_threshold: number; max_usage_duration_minutes: number | null; timezone: string }[] }
      get_owned_student_late_flag_counts: { Args: { p_student_user_ids: string[] }; Returns: { institution_id: string; student_user_id: string; late_flag_count: number; late_flag_threshold: number }[] }
      get_institution_member_late_flag_counts: { Args: { p_institution_id: string; p_membership_ids: string[] }; Returns: { membership_id: string; late_flag_count: number; late_flag_threshold: number }[] }
      get_my_late_return_summary: { Args: Record<PropertyKey, never>; Returns: { institution_id: string; institution_name: string; late_flag_count: number; late_flag_threshold: number }[] }
      report_resource_incident: { Args: { p_resource_id: string; p_booking_id: string | null; p_severity: string; p_title: string; p_description: string }; Returns: string }
      report_resource_incident_with_evidence: { Args: { p_resource_id: string; p_booking_id: string | null; p_severity: string; p_title: string; p_description: string; p_evidence_paths: string[]; p_idempotency_key: string }; Returns: string }
      update_resource_incident: { Args: { p_incident_id: string; p_status: string; p_note: string }; Returns: undefined }
      archive_resource: { Args: { p_resource_id: string }; Returns: undefined }
      restore_resource: { Args: { p_resource_id: string }; Returns: undefined }
      join_resource_waiting_list: { Args: { p_resource_id: string; p_starts_at: string; p_ends_at: string }; Returns: string }
      get_resource_booking_availability: {
        Args: { p_resource_id: string; p_starts_at: string; p_ends_at: string }
        Returns: {
          resource_available: boolean
          has_confirmed_conflict: boolean
          has_pending_conflict: boolean
          already_on_waiting_list: boolean
          can_join_waiting_list: boolean
        }[]
      }
      list_my_resource_waiting_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          entry_id: string
          resource_id: string
          starts_at: string
          ends_at: string
          created_at: string
          queue_position: number | null
          offer_expires_at: string | null
          local_date: string
          local_start: string
          local_end: string
          status?: 'waiting' | 'offered'
        }[]
      }
      cancel_resource_waiting_list: { Args: { p_entry_id: string }; Returns: undefined }
      list_pending_membership_applicants: { Args: { p_institution_id: string }; Returns: { membership_id: string; requested_at: string; applicant_name: string | null; applicant_email: string | null; requested_role: string | null; status: string }[] }
      list_institution_membership_directory: { Args: { p_institution_id: string }; Returns: { membership_id: string; applicant_name: string | null; applicant_email: string | null; requested_role: string | null; approved_roles: string[]; status: string; requested_at: string; reviewed_at: string | null }[] }
      list_owned_booking_requesters: { Args: { p_requester_user_ids: string[] }; Returns: { requester_user_id: string; requester_name: string; requester_email: string | null }[] }
      review_institution_membership: { Args: { p_membership_id: string; p_status: string; p_roles: string[] }; Returns: undefined }
      update_institution_name: { Args: { p_institution_id: string; p_name: string }; Returns: { id: string; name: string; slug: string; is_active: boolean; created_at: string; updated_at: string } }
      upsert_notification_push_subscription: { Args: { p_endpoint: string; p_p256dh: string; p_auth: string }; Returns: string }
      delete_notification_push_subscription: { Args: { p_endpoint: string }; Returns: boolean }
      claim_notification_delivery_jobs: {
        Args: { p_channels: string[]; p_limit: number }
        Returns: { id: string; notification_id: string; recipient_id: string; channel: string; title: string; body: string }[]
      }
      finish_notification_delivery_job: {
        Args: { p_id: string; p_outcome: string; p_error_code?: string | null; p_provider_message_id?: string | null }
        Returns: boolean
      }
      queue_scheduled_booking_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_public_landing_stats: {
        Args: Record<PropertyKey, never>
        Returns: { institutions_participating: number; resources_available: number }[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
