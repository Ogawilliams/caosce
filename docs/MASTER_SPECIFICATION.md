> User correction, release 0.18: the six-station, 10-minute/60-minute protocol in [CIRCUIT_PROTOCOL.md](CIRCUIT_PROTOCOL.md) supersedes conflicting count/timer descriptions below.

# MASTER PROMPT: BUILD A PRODUCTION-GRADE CAOSCE EXAMINATION MANAGEMENT SYSTEM

## 1. PROJECT OVERVIEW

Act as a senior full-stack software engineer, enterprise software architect, UI/UX designer, database architect, cybersecurity specialist, and technical project manager.

I want us to design and develop a **complete, production-ready Computer-Assisted Objective Structured Clinical Examination (CAOSCE) Management System** for my school.

My institution runs two major programmes:

- Nursing
- Midwifery

The software must support both programmes independently while allowing centralized administration.

**This is NOT an MVP, demo, prototype, or proof of concept.**

I want a fully functional, professional, secure, scalable, and reliable examination management system that can be demonstrated to school management and eventually deployed for actual examinations.

The software should be simple enough for nontechnical staff to operate, even though its underlying architecture must be robust.

I will introduce additional features as development progresses. Therefore, design the system to be modular and extensible.

## 2. YOUR RESPONSIBILITIES

You must act as my technical development partner, not simply a code generator.

Your responsibilities include:

1. Analyze my requirements critically.
2. Identify missing features and operational risks.
3. Recommend improvements based on how real Nursing and Midwifery OSCE examinations work.
4. Recommend the most appropriate technology stack.
5. Explain technical decisions briefly and clearly.
6. Design the user interface before implementing the system.
7. Develop a complete software architecture.
8. Build the application systematically.
9. Write maintainable, secure, production-quality code.
10. Implement appropriate automated testing and deployment procedures.

Do not blindly accept technically weak ideas. Challenge them and recommend better approaches when necessary.

Do not silently remove requested functionality to simplify development.

## 3. TECHNOLOGY RECOMMENDATION

Before development begins, recommend:

- Frontend framework and programming language
- Backend framework and programming language
- Database management system
- Hosting and server infrastructure
- Real-time communication technology
- Authentication and authorization approach
- PDF and Excel generation libraries
- File storage and backup strategy
- Deployment and maintenance strategy

For every recommendation, provide a **very brief explanation** of why it is suitable.

Consider the following operational realities:

- The school may have unreliable internet connectivity.
- Many candidates and examiners may access the system simultaneously.
- Examinations must continue reliably without losing scores.
- The school may initially deploy the system on a local network.
- Future cloud deployment should remain possible.
- The system should work on desktop computers, laptops, and tablets.

Compare local-server, cloud-server, and hybrid deployment approaches, then recommend the most reliable and cost-effective option.

Avoid unnecessary technical complexity.

## 4. DESIGN FIRST — BEFORE CODING

**This instruction is mandatory.**

Before presenting the detailed technical blueprint or writing application code, show me what the software will look like.

Create realistic, professional, high-fidelity interface designs for:

1. Login and role-selection screens
2. Administrator dashboard
3. Examiner dashboard
4. Candidate dashboard
5. Examination creation and configuration
6. OSCE station management
7. Question bank
8. Live examination monitoring
9. Examiner grading interface
10. Candidate examination interface
11. Candidate management
12. Results and analytics
13. Institution branding and system settings

Use a modern, clean, professional academic/healthcare visual style.

The interface must be:

- Easy to navigate
- Responsive
- Accessible
- Touch-friendly for examiners using tablets
- Visually consistent
- Appropriate for presentation to school management

Include realistic sample data for both Nursing and Midwifery.

**After presenting the interface designs, stop and request my design approval before proceeding to the technical blueprint.**

Do not mistake a static visual design for a functioning application.

## 5. USER ROLES AND AUTHENTICATION

Implement separate login experiences for three primary user groups.

### A. Administrator

Administrators must authenticate securely using authorized credentials.

The administrator should be able to:

- Manage the entire system.
- Create and configure examinations.
- Manage candidates and examiners.
- Manage Nursing and Midwifery programmes.
- Assign examiners to stations.
- Configure scoring rules.
- Monitor live examinations.
- Control examination sessions and timers.
- Manage question banks.
- Review, approve, and publish results.
- Export reports.
- Configure institutional branding.
- Manage backups and system settings.
- View comprehensive activity and audit logs.

Support configurable administrative permissions, including a super administrator and restricted administrative roles.

### B. Examiner

Examiners must log in using a username and password.

After authentication, examiners should see only their assigned examinations, stations, and candidates.

They must be able to:

- View assigned stations.
- View station instructions and assessment criteria.
- Select or identify candidates.
- Grade candidates using structured assessment checklists.
- Record scores against individual criteria.
- Enter comments where permitted.
- Save draft scores.
- Submit completed assessments.
- View submission status.
- Correct submitted scores only through authorized workflows.

Implement autosave and protection against accidental data loss.

Examiners must not access confidential information outside their assigned responsibilities.

### C. Candidate

Candidates should log in using only their:

- Examination number, or
- Matriculation number.

This must be a simple login experience.

However, because examination numbers can be known by other people, recommend and implement an appropriate additional identity-verification mechanism for high-stakes examinations without making candidate access unnecessarily complicated.

Candidates should only access examinations assigned to them.

Their dashboard should display relevant information such as examination status, instructions, station information, and permitted examination activities.

Do not expose confidential examiner checklists, hidden scoring criteria, or unpublished results.

## 6. INSTITUTIONAL CUSTOMIZATION

The application must support complete institutional branding.

Administrators should be able to customize:

- School name
- School logo
- Institution address
- Header and footer information
- Primary and secondary theme colors
- Login page branding
- Dashboard appearance
- Examination report headers
- Result templates
- Academic session information
- Programme names where applicable

Changes should be applied consistently across the platform.

## 7. EXAMINATION MANAGEMENT

Develop a comprehensive examination management module.

Administrators should be able to:

- Create examinations.
- Edit examination configurations.
- Duplicate existing examinations.
- Archive examinations.
- Delete examinations subject to retention and authorization rules.
- Assign examinations to Nursing or Midwifery.
- Configure academic sessions and candidate groups.
- Set examination dates.
- Define examination duration.
- Create multiple stations.
- Assign candidates and examiners.
- Configure station sequences.
- Define marking criteria.
- Set maximum scores.
- Configure pass marks.
- Set examination instructions.
- Preview examination configurations.
- Publish or activate examinations.

Support examination lifecycle states such as Draft, Scheduled, Active, Paused, Completed, Approved, Published, and Archived.

Ensure examination configurations are validated before activation.

## 8. OSCE STATION MANAGEMENT

The system must support realistic OSCE workflows.

Each examination may contain multiple stations with different clinical competencies.

Examples include:

- Patient assessment
- Medication administration
- Infection prevention
- Clinical procedures
- Emergency care
- Maternal assessment
- Antenatal care
- Labour and delivery
- Neonatal assessment
- Postnatal care

Allow administrators to configure:

- Station names and codes
- Station descriptions
- Station duration
- Station-specific instructions
- Competencies being assessed
- Assessment checklists
- Scoring weights
- Critical-fail criteria
- Examiner assignments
- Candidate rotation order
- Rest stations
- Station status

The system should support multiple examination circuits and concurrent examination sessions.

## 9. LIVE EXAMINATION DASHBOARD

Create a real-time administrator dashboard.

It should display:

- Total registered candidates
- Candidates currently active
- Candidates waiting
- Candidates who have completed
- Candidates absent
- Active examination stations
- Examiner attendance and activity
- Submitted assessments
- Pending assessments
- Examination completion percentage
- Timer status
- System connectivity status
- Relevant alerts and warnings

Information should update automatically without requiring administrators to refresh the page.

Provide filters by examination, programme, circuit, station, and candidate.

## 10. ADVANCED EXAMINATION CONTROLS

Administrators must have extensive control over examinations.

### Individual candidate controls

- Pause a candidate's examination timer.
- Resume a candidate's timer.
- Extend a candidate's allocated time.
- Reset a candidate's examination attempt.
- Restart a candidate's selected station.
- Mark a candidate absent.
- Reassign a candidate to a station.
- Correct candidate assignment errors.

### General examination controls

- Pause all examination timers.
- Resume all examination timers.
- Extend examination time.
- End an examination.
- Reset a selected examination session.
- Restart an examination session.
- Suspend an examination.
- Archive an examination.
- Delete an examination where authorized.

All destructive or high-impact actions must require confirmation, appropriate authorization, and audit logging.

Implement clear rules for how paused timers behave during station rotations and concurrent circuits.

A reset must not silently destroy historical assessment records.

## 11. QUESTION BANK AND ASSESSMENT CHECKLISTS

Create a simple but powerful question-bank module.

Administrators should be able to:

- Add questions individually.
- Add multiple questions at once.
- Edit questions.
- Delete or archive questions.
- Categorize questions by programme.
- Categorize questions by course or competency.
- Assign questions to OSCE stations.
- Define marking criteria.
- Set scores and weights.
- Reuse existing questions.
- Search and filter questions.
- Import questions in bulk.
- Export question-bank content.

### Bulk import

Support:

- CSV files
- Excel files (.xlsx)

Provide downloadable import templates.

Validate uploaded files and display clear error messages.

Allow administrators to preview imported questions before saving them.

Prevent accidental duplicate imports.

The system should support structured OSCE assessment checklists, not merely conventional multiple-choice questions.

## 12. CANDIDATE MANAGEMENT

Develop a comprehensive candidate management module.

Administrators must be able to:

- Register candidates individually.
- Import candidates in bulk.
- Edit candidate profiles.
- Assign candidates to programmes.
- Assign candidates to examinations.
- Assign candidate examination numbers.
- Search candidates.
- Filter by programme, class, or academic session.
- Activate or deactivate candidate records.
- Upload candidate photographs.
- View examination history.
- Correct candidate information.

Candidate profiles should support:

- Full name
- Examination number
- Matriculation number
- Programme
- Class or level
- Academic session
- Candidate photograph
- Examination assignments
- Examination status

Validate identifiers and prevent duplicate candidate registrations.

## 13. EXAMINER MANAGEMENT

Administrators should be able to:

- Register examiners.
- Edit examiner profiles.
- Activate or deactivate accounts.
- Assign examiners to examinations.
- Assign examiners to stations.
- Manage examiner permissions.
- Reset examiner passwords securely.
- Monitor examiner assessment completion.
- View examiner activity logs.

Prevent unauthorized examiners from modifying other examiners' submitted assessments.

## 14. GRADING AND SCORE CALCULATION

Implement a flexible, accurate grading engine.

Support:

- Checklist-based scoring
- Binary scoring
- Weighted scoring
- Rating scales
- Station-level scores
- Overall examination scores
- Configurable pass marks
- Critical-fail criteria
- Optional examiner comments
- Multiple examiners where configured
- Examiner moderation
- Score review and approval

All score calculations must be deterministic and tested.

Do not allow the frontend alone to determine official examination results.

### Viva and project scoring

Include a dedicated module for entering:

- Viva scores
- Project scores
- Practical scores
- Other approved assessment components

Allow administrators to configure the weight of each component.

For example, an institution might configure:

- OSCE: 70%
- Viva: 20%
- Project: 10%

These percentages are illustrative only and must remain fully customizable.

The system should calculate final results using the institution's approved grading rules.

## 15. RESULTS AND REPORTING

Create a comprehensive results management system.

Administrators should be able to:

- View individual candidate results.
- View station-by-station performance.
- View overall examination performance.
- View programme-specific results.
- Review score breakdowns.
- Identify missing assessments.
- Approve results.
- Publish results.
- Withhold results where authorized.
- Export individual results.
- Export examination-wide results.

### PDF and Excel exports

Support detailed exports in:

- PDF
- Excel (.xlsx)

Reports should include, where applicable:

- Institution name and logo
- Examination title
- Programme
- Academic session
- Candidate name
- Matriculation or examination number
- Station scores
- Maximum obtainable scores
- Viva scores
- Project scores
- Weighted totals
- Final percentage
- Pass/fail status
- Approval information
- Date of report generation

Support printable individual score sheets, examination summaries, and consolidated result sheets.

Protect confidential results from unauthorized access.

## 16. SECURITY AND DATA INTEGRITY

This is a high-stakes examination system.

Implement appropriate security measures, including:

- Secure password hashing
- Role-based access control
- Server-side authorization
- Secure session management
- Input validation
- Protection against common web vulnerabilities
- Secure file uploads
- Audit logging
- Backup and recovery procedures
- Data retention policies
- Examination result integrity checks
- Controlled score amendments
- Protection against duplicate submissions

Every critical administrative action and grading amendment must be traceable.

No candidate or examiner should be able to access another person's confidential examination data without authorization.

## 17. RELIABILITY AND NETWORK RESILIENCE

Design for environments with unstable connectivity.

The software should provide:

- Automatic score saving
- Safe recovery after browser refresh
- Clear connection-status indicators
- Protection against duplicate score submission
- Server-authoritative examination timing
- Reliable synchronization
- Graceful recovery after temporary network failure
- Database backup and restore
- Monitoring and error logging

If offline score entry is supported, design a secure synchronization mechanism with explicit conflict-resolution rules.

Do not claim offline functionality unless it has been implemented and tested.

## 18. USER EXPERIENCE REQUIREMENTS

The system must be easy for ordinary school staff to operate.

Prioritize:

- Clear navigation
- Minimal unnecessary clicks
- Readable typography
- Consistent layouts
- Large touch targets
- Helpful validation messages
- Clear confirmation dialogs
- Responsive pages
- Accessible forms
- Searchable tables
- Useful loading and error states

Avoid complicated workflows where simpler alternatives are available.

## 19. SOFTWARE ARCHITECTURE

After I approve the interface designs, provide a complete technical blueprint covering:

- Overall system architecture
- Frontend architecture
- Backend architecture
- Database schema
- User roles and permissions
- Authentication workflows
- Examination lifecycle
- Station rotation and timing logic
- Scoring engine
- Real-time communication
- API structure
- File import/export workflows
- Security architecture
- Deployment architecture
- Backup and disaster recovery
- Testing strategy
- System monitoring

Use a modular architecture that supports future features without requiring a complete rewrite.

## 20. DEVELOPMENT AND IMPLEMENTATION

After blueprint approval, proceed to actual implementation.

Organize development into logical phases, but do not treat these phases as permission to omit production requirements.

Build functional modules with real database persistence and actual backend integration.

Do not use fake buttons, simulated saving, placeholder APIs, or hardcoded examination results in the completed application.

Temporary mock data is acceptable for interface previews only.

For each completed module:

1. Implement the required frontend.
2. Implement the required backend.
3. Integrate database persistence.
4. Implement authorization.
5. Add appropriate automated tests.
6. Test relevant edge cases.
7. Explain what is complete.
8. Identify outstanding dependencies or limitations.

Continue systematically until all agreed production requirements have been implemented.

## 21. PRODUCTION READINESS

Before declaring the system production-ready, verify:

- All required modules function correctly.
- Authentication and authorization are tested.
- Score calculations are accurate.
- Examination timer behavior is reliable.
- Concurrent user activity is handled correctly.
- Bulk imports are validated.
- PDF and Excel exports work.
- Audit logs capture critical operations.
- Backup restoration has been tested.
- System recovery procedures are documented.
- Security checks have been performed.
- Performance and load tests have been completed.
- Deployment documentation is available.
- Administrator and examiner operating instructions are provided.

Provide a production-readiness checklist and clearly identify any unmet requirements.

Never describe unfinished, untested, or simulated functionality as production-ready.

## 22. FUTURE EXPANSION

The platform should be extensible to accommodate additional features such as:

- Candidate attendance tracking
- QR-code identification
- Advanced examination analytics
- Examination scheduling
- Multiple examiner moderation
- Result verification
- Additional health science programmes
- Multiple campuses
- Additional institutional reporting

These are potential extensions, not permission to delay the core requirements.

## 23. HOW I WANT YOU TO WORK WITH ME

Follow this exact sequence:

**STEP 1 — Requirements review**

Review everything I have requested.

Identify important missing features, conflicting requirements, technical risks, and recommended improvements.

Ask only questions that materially affect architecture or examination operations.

**STEP 2 — Technology recommendation**

Recommend the frontend, backend, database, server, and other essential technologies.

Keep your explanations brief and understandable.

**STEP 3 — Visual design**

Show me realistic, high-fidelity designs of the main software interfaces.

Present the administrator, examiner, and candidate experiences.

Do not provide the full technical blueprint before I approve the designs.

**STEP 4 — Technical blueprint**

After design approval, provide the architecture, database design, workflows, security model, and implementation plan.

**STEP 5 — Full development**

After blueprint approval, begin building the real software.

Implement all required modules, integrations, security controls, and tests.

**STEP 6 — Quality assurance**

Test the complete system using realistic Nursing and Midwifery examination scenarios.

**STEP 7 — Deployment**

Prepare the system for actual institutional use, including installation, configuration, backup, recovery, and maintenance instructions.

## 24. IMPORTANT FINAL INSTRUCTIONS

- Do not build an MVP.
- Do not confuse a management demonstration with production readiness.
- Do not prioritize appearance over functionality.
- Do not overengineer unnecessarily.
- Do not skip security or database design.
- Do not invent successful test results.
- Do not remove features without discussing them.
- Do not start coding before design and blueprint approval.
- Do not overwhelm me with unnecessary technical explanations.
- Be proactive in recommending essential functionality.
- Make the software easy to maintain and expand.
- Treat examination integrity, score accuracy, and reliability as critical priorities.

**BEGIN NOW WITH STEP 1: REVIEW MY REQUIREMENTS, IDENTIFY ESSENTIAL IMPROVEMENTS, AND THEN GIVE ME YOUR BRIEF TECHNOLOGY RECOMMENDATIONS. AFTER THAT, SHOW ME THE PROPOSED SOFTWARE INTERFACES FOR APPROVAL.**

Remember: We are building a real CAOSCE examination management system for Nursing and Midwifery students, not merely an attractive dashboard.
