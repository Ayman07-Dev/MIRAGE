<div align="center">

# MIRAGE

### Where imagination meets reality.

**A university AR/VR & Immersive Technology club site — pixel-art landing, glassmorphism auth portal, and a full role-based backend.**

[![Live Demo](https://img.shields.io/badge/LIVE-mirage--xr.web.app-1?style=for-the-badge&logo=firebase&logoColor=white)](https://mirage-xr.web.app)
[![Node](https://img.shields.io/badge/Node.js-20-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com)
[![Firestore](https://img.shields.io/badge/Cloud%20Firestore-Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com)
[![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)](LICENSE)

<img src="docs/01-hero.png" alt="MIRAGE hero — glitch title over perspective grid" width="100%">

</div>

---

## ✦ Overview

MIRAGE is the site of a student-run **XR build & test lab** — a club where AR, VR and MR projects get built, benchmarked and broken on purpose. The design splits in two personalities:

| Landing (8-bit) | Auth & Portal (glass) |
|---|---|
| Pixel/8-bit restyle: glitch typography, perspective grid, CRT scanlines, marquee tickers, terminal chrome | Frosted-glass panels, neon-lime accents, soft glows — clean and modern |

**Live:** https://mirage-xr.web.app

## ✦ Screenshots

<table>
<tr>
<td width="50%"><img src="docs/02-stats-lab.png" alt="Stats + The Lab section"><br><sub>Live stats & facility spec</sub></td>
<td width="50%"><img src="docs/03-divisions.png" alt="Divisions section"><br><sub>Four divisions, no spectators</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/04-arsenal.png" alt="Arsenal inventory"><br><sub>Arsenal — live inventory board</sub></td>
<td width="50%"><img src="docs/05-events-join.png" alt="Events & join section"><br><sub>Events countdown & access request</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/07-login.png" alt="Glass login terminal"><br><sub>Access terminal — role picker, Google sign-in</sub></td>
<td width="50%"><img src="docs/08-portal.png" alt="Admin portal"><br><sub>Member portal — admin & faculty invite flow</sub></td>
</tr>
</table>

## ✦ Features

**Landing**
- Pixel/8-bit art direction: glitch hero, animated perspective grid, scanline overlay, marquee tickers
- Scroll-reveal sections: The Lab · Divisions · Arsenal · Events · Join
- Live event countdown, inventory status pills, stats counter
- Fully responsive, zero external UI frameworks

**Auth & Portal**
- Three roles: **Admin · Faculty · Student** with a role-picker login terminal
- **Google Sign-In** (Identity Services) with a server-side allowlist — everyone else is rejected
- Admin-only **faculty invite flow**: admin adds faculty → system emails a temporary password → faculty verifies email → sets their own password
- Rate-limited login (8 attempts / 15 min), session cookies (7-day), portal gate overlay
- Dev-mode email outbox (SMTP ready for production)

**Backend**
- Express.js REST API (`/api/auth/*`, `/api/admin/*`, uploads, content routes)
- Cloud Firestore as the datastore (firebase-admin)
- CORS + trusted-origin config for local dev and hosting
- Runs locally (`node server/server.js`) or as a Cloud Function (gen2 export)

## ✦ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML/CSS/JS — no framework, no build step |
| Styling | Hand-rolled glassmorphism + 8-bit design system (`styles.css`, `auth.css`) |
| Backend | Node.js 20 · Express 4 |
| Database | Google Cloud Firestore (firebase-admin) |
| Auth | Session cookies · Google Identity Services · allowlist |
| Email | Nodemailer (SMTP) with file-outbox fallback |
| Hosting | Firebase Hosting (static) + Cloud Functions-ready API |
| Analytics | Google Analytics 4 (`G-TGGNL89FL8`) |

## ✦ Project Structure

```
MIRAGE/
├── index.html            # Pixel landing page
├── styles.css            # 8-bit design system
├── login.html / login.js # Glass access terminal
├── portal.html / portal.js # Member portal (roles, admin panel)
├── auth.css              # Glassmorphism system
├── firebase.js           # Firebase client SDK bootstrap
├── firebase.json         # Hosting + functions config
├── docs/                 # Screenshots
└── server/
    ├── server.js         # Express app (local listen / Cloud Function export)
    ├── routes/
    │   ├── auth.js       # login, google, verify-email, change-password
    │   ├── admin.js      # faculty invites, admin ops
    │   ├── upload.js     # image uploads (projects/events/team)
    │   └── ...           # events, projects, team
    ├── middleware/       # auth guard, validation, rate-limit
    ├── database/         # Firestore client + seed
    └── email.js          # SMTP + outbox
```

## ✦ Getting Started

```bash
# 1. clone
git clone https://github.com/Ayman07-Dev/MIRAGE.git
cd MIRAGE

# 2. configure
cp .env.example .env      # then edit secrets

# 3. install & run
cd server
npm install
node server.js            # → http://localhost:5000
```

**Environment** (`.env`) — see `.env.example`:

| Key | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID` | Google Sign-In client |
| `GOOGLE_ADMIN_EMAIL` / `GOOGLE_ALLOWED_EMAILS` | sign-in allowlist |
| `SESSION_SECRET` | cookie signing |
| `SMTP_*` | invite mail (empty = dev outbox) |
| `CLIENT_ORIGIN` / `APP_URL` | CORS + links |

## ✦ Access

| Role | How they get in |
|---|---|
| Admin | username `admin` + the `ADMIN_PASSWORD` env var |
| Student | username `student` + the `STUDENT_PASSWORD` env var |
| Faculty | invited by the admin through the portal (temp password emailed, then verified) |
| Google | allowlisted campus accounts only (`GOOGLE_ALLOWED_EMAILS`) |

> No credentials are stored in this repository. Passwords live in environment variables and are persisted only as bcrypt hashes in Firestore — rotate them via the portal's change-password flow or the `/api/auth/change-password` endpoint.

## ✦ Roadmap

- [ ] Custom domain + SSL
- [ ] Booking board for headsets/workstations
- [ ] GA4 funnel events on auth flow
- [ ] Faculty dashboard (session/bookings)

---

<div align="sub">

**MIRAGE XR Build & Test Lab** · built in XR-128, not in a template · © 2026

</div>
