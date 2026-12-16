# Shared interface style — 0.26

CAOSCE now uses one interface foundation across administrative, examiner and candidate screens. Results retains its specialised statistics and download layout while sharing the same navigation, typography and controls as the rest of the application.

## Foundation

- Inter is served locally from public/fonts, with the existing licence retained. No external font or icon service is required on the examination LAN.
- Main background: #F4F7F9. Sidebar: #0F172A. Primary actions and active navigation: #2563EB. White cards use 12px corners, subtle borders and shadows; standard controls use 8px corners.
- Shared variables in style.css define surfaces, text, borders, primary colours, radii and shadows. results.css contains Results-specific presentation rather than a competing application shell.
- Headings, labels, spacing, selects, file inputs, fieldsets, tables, cards, accordions and outline/primary button states follow the shared styles. Visible keyboard focus and disabled/read-only states remain distinct.

## Navigation and responsive layout

Desktop navigation uses aligned decorative SVG icons, readable labels and a blue active item. Icons do not alter accessible button names. The sidebar remains available while the content scrolls.

On narrow screens, navigation scrolls horizontally and automatically reveals the active tab. Form columns and content grids stack; tables retain their internal scroll containers. Buttons and ordinary form controls remain sized for tapping. The same brand treatment and typography are used on candidate access and examination pages.

A keyboard-accessible Skip to content link targets the main landmark. It remains visually clipped until focused. Reduced-motion preferences disable decorative transitions.

## Status and examination presentation

Information notices use soft blue, confirmed save notices use green, and errors use red. Draft and archived badges remain distinguishable. Procedure/Question station tags use consistent pill shapes. Submitted/pass/fail result cards retain the blue/green/red gradients and white text requested earlier; zero-submission views retain the dashed empty state.

The candidate timer remains prominent and uses tabular digits. Styling does not change server deadlines, lockout, rotation, answer saving, authentication, permissions or scoring. Institution branding chosen for PDF reports is separate from the application theme and is preserved.

## Review scope

Browser review covers all ten administrative screens at 1440px and 390px, keyboard entry through Skip to content, candidate answer/recovery/timeout flows and examiner station visibility. Screenshots are synthetic test artifacts under ignored work/. The existing workflow checks remain authoritative; this visual pass does not replace operational centre acceptance.


## Sign-in pages

Staff sign-in is available at `/login` and is also shown to signed-out users at `/`. The dedicated route can be viewed without signing out an existing staff session. Both use the same form component and existing authentication API; successful dedicated sign-in opens the workspace.

Candidate access remains at `/candidate`, with its existing identity, device pairing and attempt recovery checks. Station browser setup appears below the candidate form. Active attempts retain the examination interface.

Both entry pages share a responsive navy introduction panel, locally served Inter font, white form card, visible labels, keyboard focus styles and show/hide secret controls. No registration or password reset service is implied; staff are directed to their administrator for help.


## Matric-number entry (24 October 2026)

Staff and candidates use separate URLs (`/login` and `/candidate`); the entry pages no longer cross-link. Candidate sign-in accepts only a matric number (trimmed, case-normalised). The server resolves the examination from the HttpOnly station-pairing cookie, never from a candidate-entered exam ID or URL parameter.

Before sign-in, staff must enrol the candidate, assign them to an active team requiring station pairing, approve their identity/device admission, and pair the station laptop. Admission must remain active and unexpired, marking must be open and the physical station must match the candidate's current visit. Multiple exams do not require a candidate selector: the paired station supplies the exam context. Missing, expired, revoked, wrong-team or wrong-station pairings are rejected. Matric numbers identify candidates; they are not secret passwords. This flow relies on supervised admission and managed station access.

A server-issued recovery secret, derived from the admission's salted password hash and candidate ID, is returned only after admission and station checks pass. It unlocks the existing encrypted vault, is not persisted as plaintext by the client, and is never derived from the public matric number. After reload, the candidate re-enters their matric number to recover saving on a paired laptop; exam deadlines remain unchanged. Reissuing admission changes the secret, so reconcile pending drafts before replacing admission. The old code-based API remains for previously issued sessions and compatibility; it is absent from the candidate entry form. Staff admission screens now describe approval rather than code distribution.


## Temporary open-browser mode

At the user's request, `BROWSER_PAIRING_REQUIRED=false` is enabled in the local preview and provided in `.env.example`. Candidates can use any browser; pairing prompts and staff pairing controls are hidden, station-device binding is bypassed, and team readiness does not require paired devices. Saved plans/devices are preserved. Set the flag to `true` and restart the API to restore enforcement. If omitted, the code defaults to enforcement.

With pairing disabled, matric-only entry resolves the candidate's one eligible active or paused examination from their active enrolment and unexpired admission. Finished/cancelled attempts are excluded. No eligible exam or multiple eligible exams produce an administrator-help message; the system never arbitrarily chooses an exam. Admission and session limits, staff permissions, team start, six-station order, marking keys and server cutoff deadlines continue to apply. This temporary mode does not physically bind candidate browsers to station laptops.
