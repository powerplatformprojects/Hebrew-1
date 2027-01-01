# Copilot instructions for Hebrew Verb Builder

## Project shape

This is a mobile-first, browser-based Hebrew conjugation practice app. The primary web client is the self-contained `index.html` at the repository root: it contains the markup, CSS, conjugation data, UI state, speech/pronunciation behavior, and browser persistence. `speech-config.js` only supplies the same-origin speech-token endpoint URL.

The `api/` directory is a separate Node.js Azure Functions v4 application using ES modules:

- `api/src/functions/speechToken.js` exposes `GET/OPTIONS /api/speech-token`, validates configured origins, and exchanges the server-side `SPEECH_KEY` for a short-lived Azure Speech token.
- `api/src/functions/pronunciation.js` exposes `GET/PUT/OPTIONS /api/pronunciation`. It stores phonetic corrections in Azure Table Storage and recordings in Blob Storage. Storage is initialized lazily from `PRONUNCIATION_STORAGE_CONNECTION_STRING`, falling back to `AzureWebJobsStorage` for local Functions development.
- `api/src/functions/adminAuth.js` protects the `/admin.html` pronunciation editor with a short-lived HttpOnly cookie issued after the configured `ADMIN_SECRET` is supplied. Canonical admin corrections use the `__admin__` storage partition and are a fallback beneath personal pronunciation overrides.
- API runtime settings and the Node 20 runtime are defined by `api/local.settings.sample.json`, `api/host.json`, and `staticwebapp.config.json`.

`ios/App/App/public/index.html` is the bundled Capacitor/iOS web asset and is not the source of truth for the hosted web app. If client behavior is changed for the mobile app, keep this bundled copy synchronized with the root client before rebuilding or packaging iOS. The iOS configuration uses `com.powerplatformprojects.hebrewverb`, app name `Hebrew Verb Builder`, and web directory `www`.

## Build, run, test, and lint

There is no root `package.json`, automated test suite, or configured lint/format script. There is also no per-test command because no tests currently exist. Do not infer scripts from `node_modules` package manifests.

For local Azure Functions development:

```powershell
Copy-Item api\local.settings.sample.json api\local.settings.json
Set-Location api
npm install
npm start
```

`npm start` runs `func start`, so Azure Functions Core Tools is required. Use Azurite or a real Azure Storage connection for `AzureWebJobsStorage`; keep `api\local.settings.json` uncommitted. The sample settings include local/browser origins and the expected Speech and pronunciation-storage variable names.

The GitHub Actions workflow in `.github/workflows/azure-static-web-apps-gentle-island-09192f20f.yml` deploys on pushes and pull requests targeting `main`. It uses `/` as `app_location`, `api` as `api_location`, an empty `output_location`, and `skip_app_build: true`; the root static files and Functions API are deployed as-is. There is no application build step to run locally.

For client changes, validate manually in a browser using the hosted/static app and, when speech features are involved, the locally running Functions API. Exercise word/tense selection, all pronouns, speech fallback/token behavior, localStorage progress, and pronunciation teaching/storage as applicable.

## Client conventions

- Keep conjugation behavior and word data in the existing helpers and `WORD_BANK` model in `index.html`. A word entry contains a stable `key`, root/display metadata, glosses, and `forms`; form arrays are built by `F(pre, suffix, Hebrew, transliteration, English, explanation, IPA)`.
- Preserve the eight pronoun keys and their ordering: `i`, `youm`, `youf`, `he`, `she`, `we`, `youpl`, `they`. UI rendering, progress tracking, and form lookup depend on these identifiers.
- Preserve the three tense identifiers: `past`, `future`, and `present`. Add conjugation exceptions in the word/form data or existing helper patterns rather than duplicating rendering logic.
- The client intentionally uses browser APIs and global state: `localStorage` stores the selected root/progress, `SpeechSynthesis` is the fallback voice path, microphone recording requires HTTPS/permission, and Azure Speech is optional. Keep graceful fallback/error status behavior when adding speech features.
- Phonikud is integrated as an offline, reviewable candidate generator through `admin.html` export/import and `tools/phonikud_candidates.py`; do not silently replace human-approved IPA or recordings with model output.
- Hebrew text is displayed right-to-left while English/transliteration and explanatory text remain left-to-right. Preserve the existing direction and responsive layout rules when changing markup or styles.
- Speech token acquisition must continue through `/api/speech-token`; never put `SPEECH_KEY` or another permanent Azure credential in browser code.

## API conventions

- Azure Functions are registered with `app.http(...)` and use anonymous auth because the browser calls them directly. Enforce origin, input, and environment validation inside each handler.
- Return JSON with `Content-Type`, `Cache-Control: no-store`, and `Vary: Origin` through the local `jsonResponse` pattern. Only echo configured origins in CORS headers.
- Read secrets and deployment-specific values from environment variables (`SPEECH_KEY`, `SPEECH_REGION`, `SPEECH_ALLOWED_ORIGINS`, `PRONUNCIATION_STORAGE_CONNECTION_STRING`, `AzureWebJobsStorage`, `PRONUNCIATION_TABLE_NAME`, and `PRONUNCIATION_CONTAINER`). In Azure Static Web Apps, use `PRONUNCIATION_STORAGE_CONNECTION_STRING`; `AzureWebJobsStorage` is reserved there. Use `AzureWebJobsStorage` for local Functions host storage.
- Pronunciation requests require a validated `X-Profile-Id` header and a validated `formKey`. Keep the existing size/type checks for base64 audio, use the profile ID as the table partition key, and derive the row key with URL-safe base64 of the form key.
- Log server-side failures with the Azure Functions `context.error` API and return an explicit HTTP error; do not expose credentials or silently convert storage/service failures into success responses.

## Repository and deployment notes

`README.md` is the source for Azure Static Web Apps, Speech, and private admin setup details. Update it when required environment variables, endpoint behavior, or deployment assumptions change. `SPEECH_KEY` and `ADMIN_SECRET` belong only in Static Web App server-side settings or local settings, never in committed files.
