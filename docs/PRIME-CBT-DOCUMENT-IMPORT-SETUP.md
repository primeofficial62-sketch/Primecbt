# PRIME CBT document import setup

## Google Drive

The Admin > Materials > Google Drive Import tool reads a shared folder, lists its child folders and PDFs, lets the admin browse into a folder, select PDFs, and imports them into the selected PRIME CBT course.

Configure one of these options as Cloudflare Worker secrets on the `primecbt` Worker:

### Public shared folders
- `GOOGLE_DRIVE_API_KEY`

In Google Drive, set the source folder to **Anyone with the link – Viewer**. A Google Cloud API key with the Google Drive API enabled is required for the Drive API file listing and downloads.

### Private folders
Configure all three:
- `GOOGLE_DRIVE_CLIENT_ID`
- `GOOGLE_DRIVE_CLIENT_SECRET`
- `GOOGLE_DRIVE_REFRESH_TOKEN`

The OAuth consent must grant the Drive read-only scope `https://www.googleapis.com/auth/drive.readonly`. Use an offline refresh token. The Worker exchanges it for short-lived access tokens and never sends the credentials to the browser.

The importer lists up to 10,000 entries per folder browse, supports opening nested folders, and imports selected PDFs in batches of five. Exact file duplicates and already-imported Drive file IDs are skipped.

## Legacy Office conversion

PDF, PPTX, DOCX, PPT and TXT can be processed by PRIME CBT's document reader. Legacy binary DOC and PPT uploads are converted to PDF using CloudConvert. Configure this Cloudflare Worker secret to enable that conversion:

- `CLOUDCONVERT_API_KEY`

Without it, legacy DOC/PPT conversion returns a clear setup error; the other supported formats do not depend on CloudConvert.

## AI providers

- Groq is the primary text provider. The existing `GROQ_API_KEY` Worker secret remains a fallback.
- Add Gemini and additional Groq keys in Admin > API Keys. Set each key to Primary or Backup.
- Gemini remains the fallback for scanned-PDF vision and when Groq is unavailable.
