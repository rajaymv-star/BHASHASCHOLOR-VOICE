# BhashaScholar Voice

### One-Click Run (No Local Setup Required)
CHANGE PORT TO PUBLIC OR OPEN IN EXTERNAL BROWSER
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/rajaymv-star/BHASHASCHOLOR-VOICE?quickstart=1)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/rajaymv-star/BHASHASCHOLOR-VOICE)

* **Option A (Instant Cloud IDE + Live Preview):** Click **Open in GitHub Codespaces** above—it automatically installs dependencies, starts the server, and opens the running app in your browser.
* **Option B (1-Command Local Docker):**
  ```bash
  git clone [https://github.com/rajaymv-star/BHASHASCHOLOR-VOICE.git](https://github.com/rajaymv-star/BHASHASCHOLOR-VOICE.git) && cd BHASHASCHOLOR-VOICE && docker compose up --build
# BhashaScholar Voice (Scholarship Saathi)

A voice-first government scholarship assistant built for rural Indian students in **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Telugu (`te-IN`)**.

## Problem & Voice-First Solution

Millions of eligible rural students miss out on central and state government scholarships because portals are text-heavy, full of confusing terms (`Bonafide`, `IFSC`, `Aadhaar Seeding`, `DBT`), and often require paid middlemen or cyber cafés.

**BhashaScholar Voice** replaces complex forms with a guided, phone-first voice conversation:
- **Immediate Anti-Fraud Protection**: Reminds students at start and confirmation that government scholarships are 100% free.
- **Spoken Indian Input Parsing**: Understands colloquial answers like `"1.5 lakh"`, `"80 thousand"`, `"inter"`, `"plus two"`, `"btech"`, `"AP"`, and `"UP"`.
- **12 Real Central & State Schemes**: Matches schemes across class, category, income, and state, and explains every required document and **where to obtain it** (Village Secretariat, Tehsildar, School Principal, or Bank branch).
- **Mid-Flow Glossary Help**: Students can ask `"What does bonafide mean?"` at any step without losing their progress.
- **Full Audio Readback & Judge-Safe Fallback**: Uses browser Web Speech API (`SpeechRecognition` + `speechSynthesis`) with a built-in quick-chip and text fallback for desktop testing without a microphone.

## One-Command Run (Docker)

> **Zero secrets required**: No API keys and no `.env` file are needed to build or run this app. It runs completely end-to-end in **Local Voice Mode**.

```bash
docker compose up --build
```

Then open **http://localhost:3000** in your browser.

To stop the container:

```bash
docker compose down
```

## Local Node.js Run (Without Docker)

```bash
npm install
npm start
```
