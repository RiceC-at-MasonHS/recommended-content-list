Apps Script deployment & usage

Goal
- Accept share POSTs from the installed PWA and append rows to a Google Sheet.
- Resolve tracker/aggregator URLs (Google News, bit.ly, etc.) to the real source URL at POST time.
- Suggest tags from a bounded vocabulary; auto-detect likely tags from the shared URL's domain.
- Serve the content list and tag config to the PWA front end.

Setup
1. Create a Google Sheet with headers (first row):
   id, timestamp, title, text, url, tags, thread, senderEmail, status, rawPayload
2. Open the Script editor (Extensions → Apps Script) and paste `Code.gs` from this repo.
3. In the script, set `SHEET_ID` to your Sheet ID or set a script property (Project Settings → Script properties).
4. Replace `TEACHER_EMAIL` in the code with your teacher email. This deployment only allows that email to post.

Deployment (domain-auth option)
1. Click **Deploy → New deployment**.
2. Select **Web app**.
3. Set **Execute as**: *User accessing the web app*.
4. Set **Who has access**: *Anyone in <your-school-domain>*.
5. Deploy and copy the `exec` URL.

Note: After deployment, add the `APPS_SCRIPT_WEB_APP_URL` value to your repository secrets so CI can inject it into `manifest.json` at deploy time. Do not commit the `exec` URL or any secrets into the repository.

Important: If you edited `apps-script/Code.gs` in the repo, you must redeploy the Apps Script web app in the Apps Script editor for changes to take effect: create a new version and update the deployment.

Testing
- For initial tests, temporarily allow access to "Anyone, even anonymous" and use `curl` or Postman to POST to the exec URL.
- When testing from the installed PWA on your phone, deploy with domain access and ensure you are signed into the school account in Chrome.

Tag vocabulary
- Edit `ALLOWED_TAGS` in Code.gs to match your courses and content types.
- Edit `DOMAIN_TAG_MAP` to add domain → tag hints (e.g. 'desmos.com' → ['math', 'tool']).
- Tag matching is case-insensitive; canonical casing is preserved from ALLOWED_TAGS.

Nightly tag normalization (optional but recommended)
1. In the Apps Script editor, go to Triggers (clock icon).
2. Add trigger → function: `normalizeTagsNightly` → event source: Time-driven → Day timer → pick a time (e.g. 2–3 AM).
3. This sweeps the sheet and strips any tags not in the current ALLOWED_TAGS, keeping data clean after vocabulary changes.

Notes
- The code uses `Session.getActiveUser().getEmail()` for authorization; this requires domain deployment and that the browser includes Google cookies.
- `doGet ?getTags=1` returns the allowed tag list and domain map (no auth required — config only).
- `doGet ?status=published` returns the public content list for the student-facing PWA.
- `doGet ?whoami=1` returns the caller's email and whether they are the teacher (used for admin badge).
- `doPost` supports `action=create` (default), `action=update`, and `action=delete`.
- Pass `htmlResponse=1` in a POST to receive an HTML success/error page instead of JSON — used by the share confirmation flow.

Security
- Recommended deployment: "Execute as: User accessing the web app", "Who has access: Anyone (even anonymous)".
  - Anonymous GET: returns published list and tag config (public read is intentional).
  - Authenticated POST: `getActiveUser().getEmail()` is checked against TEACHER_EMAIL; anonymous POSTs are rejected.
- Do not commit SHEET_ID or TEACHER_EMAIL to a public repo — set them as Script Properties instead (Project Settings → Script properties).

Troubleshooting
- URL unwrapping: if a Google News or short URL is not resolving, add its domain to TRACKER_DOMAINS in Code.gs.
- Auth failures: ensure the teacher is signed into their school Google account in Chrome before sharing.
- Tag not appearing: check that the tag exists in ALLOWED_TAGS with matching case; run normalizeTagsNightly manually to fix existing rows.

End of file.
