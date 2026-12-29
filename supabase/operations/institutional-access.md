# University access and verification

## Deploy and verify

Apply the institutional_access migration after campus_release and release the web build together. The old student signup form cannot create an enrollment after this migration. Existing campus members and pending approvals are preserved. Existing equipment starts with internal access and its existing hourly rate. Campus staff can opt in to visitor access from Access & pricing. No campus is automatically partnered.

Use /universities for public discovery and /access for applications. Direct student membership inserts are denied. Equipment managers use the existing pending membership queue. Administrators use /institution/access with a verified authenticator. Every new university starts with mandatory staff MFA. Existing campuses keep their prior staff MFA setting outside the new sensitive workflows.

## First administrator

Only a trusted platform operator using the database console can provision a university. Review the pending queue privately.

```sql
select id, email, details->>'name' as university, details->>'domain' as requested_domain,
       details->>'website' as website, created_at
from resourcehub_private.access_applications
where kind='institution' and status='pending'
order by created_at;
```

Independently confirm that the institution controls its domain, that the applicant has authority to act for it and that the official contact is genuine. Use a published university contact obtained independently of the application. Check for an existing institution before provisioning. Record a short decision reason suitable for the applicant. Never include sensitive internal investigation notes.

```sql
-- Replace the placeholder UUID, domain and slug with independently verified values.
select resourcehub_private.verify_university(
  '<application-uuid>'::uuid, 'university.example', 'university-example',
  'Authorized contact confirmed by the registrar.'
);
-- To reject a different pending application, pass null for the domain and slug.
select resourcehub_private.verify_university(
  '<declined-application-uuid>'::uuid, null, null, 'Please apply through the registrar.'
);
```

For an existing campus without a verified domain, apply the same independent verification before binding one. A university can have one primary domain. Use verified roster entries for other addresses.

```sql
insert into resourcehub_private.campus_profiles(institution_id,domain)
values ('<institution-uuid>'::uuid, 'university.example')
on conflict (institution_id) do update set domain=excluded.domain;
```

## Normal operations

- Administrators can upload a roster, share an application link or draft an individual invitation. Staff send invitations themselves. Roster matches never grant membership automatically. Check the ID, enrollment and graduation date before approval, including on campuses without a configured domain.
- Approve an independent project for one resource and date range. Visiting students need endorsement from their active home institution and approval from a different person at the host. Managers can restrict resources to internal users, a department, partners or individually approved researchers. The existing training gate still applies at approval and checkout.
- Visits end at midnight in India after the approved last day. Access checks run at booking, approval, rescheduling and checkout. Appointment history and returns remain available. Review affected future reservations with the manager after revocation or policy changes. Reservations are not silently cancelled.
- A partner rate falls back to the visitor rate and then the equipment base price. The booking records the applicable INR hourly rate. Existing reservations retain their rate until moved. No payment is collected.
- The evidence bucket is private. The UI issues 60-second download links. Review documents as untrusted files. Do not copy them into public buckets. Access events and institutional decisions stay in the private schema.

## Recovery

If external applications must pause, set the affected equipment to internal access and review affected reservations. Keep the data and booking authorization trigger intact. Validate any follow-up migration against the SQL tests and local Auth, Storage and PostgREST before release.
