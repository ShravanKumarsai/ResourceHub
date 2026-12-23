# ResourceHub design review

The main student question is “Can I use this instrument at the time I need it?” The main manager question is “Which listing needs my attention?” Those questions led to two different layouts. Discovery gives the search field and category images room. The workspace keeps names, rates, status and actions close together.

![Equipment discovery on a desktop](design/discovery.jpg)

[Phone layout](design/phone.jpg) · [Catalogue](design/catalogue.jpg) · [Manager inventory](design/manager.jpg)

These screenshots use a synthetic staging inventory. The robot illustrates the equipment directory. Actual suggestions, listings, prices and booking windows come from the connected institution.

## Product research

| Reference | Observation | ResourceHub decision |
| --- | --- | --- |
| [Cheqroom scheduling](https://www.cheqroom.com/features/reservations-scheduling/) | A reservation calendar shows conflicts before a request is submitted. | Keep the signed-in week beside the booking flow. Selecting an open period sets the day and start, then rechecks availability. Keep the purpose if a slot goes away. |
| [LabArchives Scheduler](https://www.labarchives.com/products/scheduler) | Lab scheduling combines group permissions, quotas, costs and equipment access. | Show the hourly price, approval requirement and training cues before the request. Restrict the schedule to authorised students and omit other students’ identities. |
| [BoardUI search](https://www.boardui.com/components/search-field) | A named search field can support text entry, keyboard clearing and submission. | Escape clears and retains focus. Enter transfers the query and category to the catalogue URL. The clear button remains reachable by touch. |
| [Transitions.dev](https://transitions.dev/) and [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/) | Short movement can show what changed and where the selection went. | Move one indicator between guide steps. Fade in new results. Use visible progress during a hold, then commit on release. Keep a two-press path for keyboard and touch. |
| [Motion accessibility](https://motion.dev/docs/react-accessibility) | Reduced motion needs equivalent state feedback. | Suppress scaling, smooth scrolling and long transitions. Keep the selected step, progress text and confirmation labels available. |

## Visual system

- **Type and spacing.** Geist Sans handles headings and controls. The mono face is reserved for short labels. Following [Carbon spacing](https://carbondesignsystem.com/elements/spacing/overview/), use a small repeatable scale. Controls have 8–12 px internal gaps. Cards have 16–20 px padding, dialogs have 24 px and page gutters grow from 16 to 32 px. At 320 px the manager controls wrap and the search action retains its accessible name.
- **Colour.** Following [Radix colour roles](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale), separate the page canvas (#F7F7F4), white surfaces, lines (#DEDFD9), secondary copy (#5D605C) and ink (#191A18). Use orange (#FF681F) behind dark search text. Use darker rust (#A53B09) for small links and focus. Keep red for destructive actions and retain written status labels.
- **Icons and targets.** Use the [Lucide grid and stroke conventions](https://lucide.dev/guide/design/icon-design-guide) at 16–20 px inside larger controls. Keep visible verbs for editing, archiving and deletion. The [WCAG target guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) applies to the clickable area, including the surrounding button.
- **Dialogs.** Follow the [WAI-ARIA modal pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). Give each dialog a title, constrain it to the viewport, support Escape and return focus to its trigger. The destructive dialog names the listing and explains what is protected before the manager confirms.
- **Inventory size.** A single result uses the full row. Multiple listings use a comparison grid. An empty category offers preparation advice. A missing photo uses an illustration to avoid implying that a particular model is available.

## Operational choices

All current campuses use Asia/Kolkata. Store instants with offsets and calculate day boundaries, week windows, handover filters and report intervals in IST. Calendar exports preserve the instant. Monetary inputs represent rupees, with Indian number grouping and precision to paise. No foreign exchange was performed.

Managers can unlist, archive or delete their own equipment. Unlisting pauses discovery. Archiving preserves history and allows restoration as a draft. Permanent deletion requires an unused resource. Bookings, waiting lists, incidents, clearances, maintenance and equipment logs prevent it. The database retains the institutional audit trail. Browser-local history and shortlists remain on the device.

## Verification

Automated checks cover reflow, axe rules, reduced motion, keyboard search and the guide. The staging walkthrough used a browser in America/Chicago to verify IST, checked open and occupied windows, exercised a stale selection and retried a failed schedule. A manager duplicated a listing, uploaded a PNG, cancelled a deletion, then confirmed by keyboard. The original booked listing remained and the duplicate and its upload disappeared. Automated checks cannot certify complete screen reader or switch-device usability.
