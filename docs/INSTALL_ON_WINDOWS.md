# Install on a Windows PC

This package is for practice and local acceptance testing. It is not yet a signed, self-contained installer or a certified live-examination release.

## What goes on each computer

Choose **one server PC** to keep all examination records. Install CAOSCE there. The candidate and examiner PCs need a current browser and a wired connection to that server; they do not need separate database installations. Installing a server on another PC creates a separate database and does not copy existing records.

## First installation

1. Use a Windows PC supported by Node.js 24 and Docker Desktop, with Docker Desktop running in Linux-container mode. These prerequisites are not bundled. Internet is required for the first installation.
2. Extract the complete ZIP into a permanent folder, such as `Documents\CAOSCE`. Do not run it from inside the ZIP or move it after installation.
3. Double-click **Install CAOSCE.cmd**. Choose the server address, administrator username and a password of at least 14 characters. There is no default password. For use on this PC alone, accept `http://localhost:3000`. For wired-network testing, enter the server's fixed local IP, such as `http://192.168.1.10:3000`. All browsers must use that exact address.
4. Wait for “Installation complete”. Setup installs dependencies, builds the application, starts PostgreSQL, applies migrations and creates your administrator account. It does not add demonstration candidates or results.
5. Double-click **Start CAOSCE.cmd**. When it says ready, open the staff or candidate address printed in the window. Keep this window and Docker Desktop running. Press **Ctrl+C** in that window to stop the application; saved records remain in PostgreSQL.

For other wired PCs, allow inbound TCP port 3000 for the server on the Windows **Private** network profile, then use the chosen server address. Database port 55440 and API port 3001 stay local to the server. Setup does not change firewall rules. Network acceptance remains to be completed on your actual centre hardware.

## Important limits

- This first package uses HTTP practice mode. HTTPS deployment, secure cookies and a security review are required before live examination use. Do not expose it to the public internet.
- Browser pairing is disabled as requested. Candidate entry uses matric number, but enrolment, admission and an active examination are still required.
- The candidate must have exactly one eligible active examination. If there are several, an administrator must resolve the ambiguity.
- Setup refuses to overwrite an existing `.env`. If setup fails after configuration is created, keep the folder and database and ask for help resuming it; do not erase them to retry.
- The database uses Docker's `caosce_install` project volume. Keep `.env` private: it contains the generated database password. Administrator passwords are not written there.
- Do not run `docker compose down -v` or remove Docker volumes: that deletes saved examination data. A tested backup/restore process is still required before relying on this installation.
- This is a Windows setup package with prerequisites, not software that runs unchanged on every operating system. A standalone offline installer and signed upgrades remain future work.

## Remaining before live use

1. Complete a real backup-and-restore drill and document recovery and retention.
2. Verify installation and upgrade on a clean Windows PC; add resumable setup and signed/offline distribution.
3. Configure and verify HTTPS, managed-browser lockdown, device policies and least-privilege service accounts.
4. Run a complete six-station rehearsal on the actual wired LAN with the agreed candidate load and up to 25 examiners, including outages and failed laptops.
5. Agree and implement result approval/publication/withholding and controlled result amendments.
6. Complete institution acceptance for attendance, identity checks, account/password recovery and any additional marking rules. Bulk examiner import and a reusable checklist bank remain optional workflow improvements.

Encrypted in-browser drafts are implemented, but full offline application loading/delivery and accepting answers after the server cutoff are not provided.
