# Mobile access and privacy

Open **Accessibility and install** in the site footer or visit `/preferences`. Preferences use a browser-wide, first-party cookie for up to one year. They apply to every account using that browser. Server rendering reads four allowlisted flags to avoid a flash of full-size photos before hydration.

- **Larger text** increases the root font size and form control size. Browser zoom remains available.
- **Low data** skips listing photos, decorative lab images, and speculative resource preloads. It also turns on reduced motion. Account verification codes and upload previews remain usable.
- **Reduced motion** minimizes CSS motion and smooth scrolling independently of device preferences. The site continues to respect the operating system setting.
- **हिन्दी** switches the settings interface, offline notice, and directory shortcut. `/hi` offers translated search controls and booking guidance. Equipment specifications, safety rules and signed-in workflows retain their original language. `/lite` is the English text directory.
- **Install ResourceHub** invokes the browser's installation prompt where available. Safari on iPhone uses Share → Add to Home Screen. Supported launchers expose shortcuts to bookings, offline reference, and the directory.

## Offline booking reference

On an approved, active student booking, choose **Save offline** or swipe left across the row to open the same dialog. A gesture never submits a form. Choose a unique, long passphrase. Encryption and decryption run in Web Crypto on the device. The passphrase is neither sent to the server nor stored by ResourceHub. A browser password manager may offer to save it.

The encrypted record contains the booking ID, resource label, date, IST start and end times, and save time. Every save replaces the previous record in that browser. AES-GCM uses a fresh 96-bit IV, with a 256-bit key derived through PBKDF2-SHA256, a fresh 128-bit salt, and 600,000 iterations. No handover code, proof of authorization, email, or session token is included.

Open `/offline` in the same browser or installed app. The public service worker caches only the reader module. A failed document navigation to this route returns a local HTML shell. Other disconnected pages retain the generic reconnect screen. Private pages and API responses stay out of Cache Storage. Check the save confirmation for offline readiness. Without a controlling service worker or available Cache Storage, reconnect before unlocking.

The reader clears its display after one minute, on tab changes, or on **Lock**. **Remove saved copy** deletes the local encrypted record. Signing out does not remove it. Avoid saving on shared devices. A record can be stale after rescheduling, maintenance or cancellation. Staff must verify the live booking before handover. Losing the passphrase requires saving a fresh copy while signed in.

## Validation

Run `node --test lib/pwa/*.test.mjs` for local storage, authentication of encrypted copies and offline worker checks. Run `pnpm exec playwright test e2e/mobile-preferences.spec.ts` against a loopback production build for browser-level installation of the service worker, offline unlock, keyboard access, text scaling, and accessibility checks.
