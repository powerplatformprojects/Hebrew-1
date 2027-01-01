# Hebrew Verb Builder

A mobile-first Hebrew conjugation practice app.

## Features
- Word picker and tense picker on the practice screen
- Animated Hebrew prefix/suffix construction
- Pronoun icons
- Hear it / Say it speech practice
- Success sound and large visual success feedback
- Next button cycles conjugations and advances to the next word after the last one
- About 50 Hebrew word/root entries, with a randomized session set each load
- Progress saved in the browser with localStorage

## Hosting
The app can run as an Azure Static Web App on the Free plan. This hosts the static page and the `/api/speech-token` Azure Functions endpoint together, so the browser calls the API on the same site. `api/` exchanges the Speech resource key for a short-lived token. The permanent key stays in the Static Web App's server-side settings.

### Azure Speech setup

1. The Azure Static Web App is already connected to `powerplatformprojects/Hebrew-1` on the `main` branch, with `/` as the app location, `api` as the API location, and an empty build output location.
2. In the Static Web App's server-side environment variables, add `SPEECH_KEY` from the `verbtrainer` Speech resource. `SPEECH_REGION=eastus` is already configured. The API endpoint is `/api/speech-token`.
3. `speech-config.js` is configured to call `/api/speech-token` on the same site.
4. For the Teach pronunciation feature, add `PRONUNCIATION_STORAGE_CONNECTION_STRING` with a general-purpose v2 Azure Storage connection string, `PRONUNCIATION_TABLE_NAME=PronunciationCorrections`, and `PRONUNCIATION_CONTAINER=pronunciation-corrections`. The API creates the Azure Table and Blob container on first use. In Azure Static Web Apps, use the custom connection setting because `AzureWebJobsStorage` is a reserved name. For local Functions development, the API falls back to the `AzureWebJobsStorage` value in `api/local.settings.json`.
5. Commit and push the app/API changes. Azure's GitHub workflow will deploy the site and API together. Use the new `*.azurestaticapps.net` address to test; GitHub Pages can remain available until the new site works.

For local Functions development, copy `api/local.settings.sample.json` to `api/local.settings.json`, put a Speech key in `SPEECH_KEY`, and use Azurite or an Azure Storage connection string for `AzureWebJobsStorage`. Do not commit the local settings file.

### Private pronunciation admin

The private admin page is `/admin.html`. Configure a long random `ADMIN_SECRET` in the Static Web App server-side settings (and in local settings for development), then sign in with that secret. The page reads the app's `WORD_BANK` and saves canonical IPA corrections or recordings. Canonical corrections are used as a fallback for users who do not have a personal pronunciation override.

The admin page can export the app's forms for Phonikud review. To generate candidates locally, install Python 3.10-3.12 dependencies with `python -m pip install -r tools/requirements-phonikud.txt`, download the Phonikud ONNX model, and run:

```powershell
python tools\phonikud_candidates.py phonikud-input.json phonikud-output.json --model path\to\phonikud-1.0.int8.onnx
```

Import `phonikud-output.json` in the admin page, review the IPA, and save only approved forms. Phonikud output is a candidate; recordings and explicit human corrections remain higher priority.

Azure Speech F0 is the free Speech tier. Azure Static Web Apps Free includes managed HTTP APIs, while Azure Functions usage and Azure bandwidth can have limits or charges depending on the subscription and usage. Keep the Speech key private and rotate it if it is ever exposed.
