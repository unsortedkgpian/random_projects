# AI Job Applier

A Chrome (MV3) extension that **detects job application forms**, asks your **permission**,
then **auto-fills** them and writes **tailored free-text answers** grounded in a **living RAG
knowledge base** built from your **GitHub live projects + resume** — using the **Gemini free
API**. Nothing is ever submitted without your one-click approval.

> Permission-gated by design: it never mass-applies and never submits behind your back.

## How it works

```
page loads ──► Detector spots an application form ──► notification + in-page "Apply?" banner
                                                          │ (you click Apply = permission)
                                                          ▼
        Autofill maps your profile → fields, injects your resume file, and for each
        free-text question asks the AI layer for an answer ──► RAG retrieves your most
        relevant GitHub projects + resume snippets ──► Gemini drafts a tailored answer
                                                          │
                                                          ▼
                       fill → 5s review countdown → submit (cancelable)
```

The **RAG knowledge base** keeps itself current: a daily background sync (and a **Sync now**
button) re-pulls your GitHub repos and re-embeds only what changed, so the day you push a new
project it can be cited in your next application.

## Setup

1. **Get a Gemini API key** (free): https://aistudio.google.com/app/apikey
2. **Load the extension**
   - Open `chrome://extensions`
   - Enable **Developer mode** (top-right)
   - Click **Load unpacked** → select this `job-applier/` folder
3. **Configure** — click the extension icon → **Options** (or right-click → Options):
   - Paste your **Gemini API key**
   - Enter your **GitHub username** (optionally a Personal Access Token for private/pinned
     repos and higher rate limits)
   - **Upload your resume** (PDF or text)
   - Fill the **profile** form (name, contact, links, work authorization, etc.)
   - Click **Sync now** and wait for the indexed-projects list to populate
4. **Use it** — browse to a job application (Greenhouse / Lever / Ashby supported in v1).
   When the **Apply?** banner appears, click **Apply**, review the filled form during the
   countdown, and let it submit.

## What's supported (v1)

| Area | Status |
| --- | --- |
| Greenhouse / Lever / Ashby application forms | ✅ adapters |
| Any other ATS / company form | ✅ generic label-matching autofill |
| RAG from GitHub + resume, daily auto-sync | ✅ |
| Gemini-written, project-grounded free-text answers | ✅ |
| Permission gate + review-before-submit | ✅ |
| LinkedIn Easy Apply, Workday | ⏳ v2 |
| Indeed, auto-submit mode, log to job-tracker Sheet | ⏳ v3 |

## Privacy

Everything runs **locally in your browser**. Your profile, resume, and the RAG vector index
live in `chrome.storage` / IndexedDB on your machine. The only network calls are to
**api.github.com** (your repos) and **generativelanguage.googleapis.com** (Gemini). No backend.

## Project layout

See `src/` — `content/` (detection + autofill in the page), `background/` (Gemini + RAG +
notifications), `lib/rag/` (the knowledge base), `options/` and `popup/` (UI).
