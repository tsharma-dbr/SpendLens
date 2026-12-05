# SpendLens member access

## Add people

Configure the web service and backend with the same Clerk instance. In a new workspace, set `ADMIN_EMAIL` to a verified owner's address before the first sign-in. People with an existing environment-specific role retain that role. The administrator opens **People & Roles**, enters one colleague's address, and selects **Invite as member**. Repeat for additional people. Clerk delivers each personal link. The recipient appears in the list after completing sign-in. Existing Clerk users can sign in directly. The Clerk instance's sign-up policy still governs independent registrations.

## Permissions

Every new member can use the shared analysis workspace subject to its plan settings. The API checks the stored role for the current environment. Listing users, issuing invitations, changing roles, deleting datasets, clearing advisor chat and creating billing orders require an administrator. Members see the shared workspace data. This release does not create separate customer workspaces.

## Mobile and capstone downloads

Android, iPhone, iPad, Scriptable and the legacy HTML entry point open the authenticated web workspace at `https://zenitho.org/mobile`. Deploy the matching frontend and backend to enable the Mobile analysis page. The browser handles sign-in. The API serves the sample workbench only to a signed-in workspace user. A current session and internet connectivity are required. A local CSV is processed inside the browser for the current session. A reload or sign-out discards the import. The standalone capstone ZIP includes the public and synthetic examples for academic review. Previously distributed offline copies remain readable.

Set `SPENDLENS_SUBMISSION_ZIP` to the absolute server path of the supplied ZIP outside the public web directory. The Capstone page streams this file after sign-in. The source directory `backend/mobile-workbench-source` contains the editable analysis workbench. To rebuild its server resource from the project root, run `python backend/mobile-workbench-source/prepare.py PATH_TO_CAPSTONE_ZIP backend/resources/mobile-workspace.html`.

## Repeat the access tests

From the backend directory, install the project dependencies and run `python -m unittest discover -v -s tests -p test_member_access.py`. The tests use ephemeral RSA-signed sessions, in-memory MongoDB emulation and stubbed Clerk HTTP services. They create two synthetic members and an owner in the test database. Test profiles disappear when the suite exits. The invitation delivery test never sends email.

For a hosted acceptance test after deployment, have an administrator invite an authorized recipient. The recipient signs in on the web and on a phone, confirms the Member role and opens Mobile analysis. Sign out and check that reopening the mobile page prompts for sign-in.

Provider reference: [Clerk user invitations](https://clerk.com/docs/guides/users/inviting).
