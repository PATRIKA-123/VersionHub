<div align="center">

<!-- Animated Gradient Header Banner --> <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0B0E14,50:8B5CF6,100:2DD4BF&height=220&section=header&text=VersionHub&fontSize=70&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Self-Hosted%20Git%20Platform%20%7C%20Merge%20Rooms%20%7C%20CI%20%7C%203D%20Developer%20Profiles&descAlignY=60&descSize=17" width="100%" alt="VersionHub Header Banner" />

<!-- Animated Typing SVG --> <a href="https://versionhub.onrender.com"> <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=19&duration=3000&pause=1000&color=2DD4BF&center=true&vCenter=true&width=720&lines=Own+Your+Code.+Zero+Vendor+Lock-in.;Custom+Bare+Git+Engine+%2B+Express+%2B+Prisma;Issues,+Discussions,+Orgs,+Webhooks+%26+Live+Editor;Interactive+Merge+Rooms+%26+3D+Cartoon+Avatars" alt="Typing SVG" /> </a>

<br />

<!-- Live Demo & Navigation Buttons --> <p> <a href="https://versionhub.onrender.com"> <img src="https://img.shields.io/badge/🌐\_Live_App-versionhub.onrender.com-8B5CF6?style=for-the-badge&logoColor=white" height="36" alt="Live Demo" /> </a>   <a href="#-screenshots--preview"> <img src="https://img.shields.io/badge/📸\_Preview-Screenshots-2DD4BF?style=for-the-badge&logoColor=0B0E14" height="36" alt="Screenshots" /> </a>   <a href="#-quick-start"> <img src="https://img.shields.io/badge/🚀\_Quick_Start-141923?style=for-the-badge&logoColor=white" height="36" alt="Quick Start" /> </a>   <a href="#-architecture"> <img src="https://img.shields.io/badge/🏗️\_Architecture-46E3B7?style=for-the-badge&logoColor=0B0E14" height="36" alt="Architecture" /> </a> </p>

<!-- Tech Stack Badges --> <p> <img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js" /> <img src="https://img.shields.io/badge/React-Vite-61DAFB?style=for-the-badge&logo=react&logoColor=0B0E14" alt="React" /> <img src="https://img.shields.io/badge/Prisma-PostgreSQL-2D3748?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma" /> <img src="https://img.shields.io/badge/Socket.io-Realtime-010101?style=for-the-badge&logo=socket.io&logoColor=white" alt="Socket.io" /> <img src="https://img.shields.io/badge/Tailwind-CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" /> <img src="https://img.shields.io/badge/Deploy-Render-46E3B7?style=for-the-badge&logo=render&logoColor=0B0E14" alt="Render" /> </p>

</div>

---

## 📸 Screenshots & Preview

> **Live Deployment:** <https://versionhub.onrender.com>

### 🏠 Landing Page

<p align="center"> <img src="docs/assets/landing.png" alt="VersionHub Landing Page" width="100%" /> </p>

### 🧑‍🚀 Developer Profile & 3D Cartoon Avatar Picker

<p align="center"> <img src="docs/assets/profile.png" alt="VersionHub Profile Page" width="100%" /> </p>

### 📂 Repository Explorer & Code View

<p align="center"> <img src="docs/assets/repo.png" alt="VersionHub Repository Page" width="100%" /> </p>

---

## ✨ Features

| Module | What's Built |
| :--- | :--- |
| **🎨 Obsidian Dark UI** | Glassmorphic dark workspace (`#0B0E14` canvas, `#141923` slate cards, `#8B5CF6` → `#2DD4BF` accents), `Inter` & `JetBrains Mono` typography, and `Ctrl+K` global search (`SearchPage`). |
| **🧑‍🚀 3D Cartoon Avatars** | Interactive **3D Cartoon Avatar Picker** (`Avatar3DPicker.jsx` + `avatarPresets.js`) with live preview, curated presets, and instant profile sync. |
| **📦 Bare Git Engine & HTTP Sync** | Custom object & ref store (`packages/engine`) plus Git HTTP transport (`routes/gitHttp.js`) and repo sync (`routes/sync.js`). |
| **🔀 Merge Room & Code Reviews** | Full review workspace (`MergeRoomPage`, `RepoReviewsTab`) with inline diffs, approvals, and conflict/merge readiness checks. |
| **💬 Issues, Discussions & Live Editor** | Built-in `RepoIssuesTab`, `RepoDiscussionsTab`, `GlobalCollabPage`, and real-time `LiveEditorPage` powered by WebSockets (`lib/realtime.js`). |
| **⚙️ CI Actions, Webhooks & Integrity** | Automated CI checks (`lib/ci.js`, `RepoActionsTab`), outbound webhooks (`lib/webhooks.js`, `RepoWebhooksTab`), and repo integrity verification (`RepoIntegrityTab`). |
| **🏢 Organizations & Collaboration** | Org management (`OrgsPage`, `routes/orgs.js`), member roles (`RepoMembersTab`), invites (`InvitePage`, `routes/invites.js`), and notifications (`lib/notifications.js`). |
| **🔐 Auth, TOTP & PATs** | `vh_session` cookie auth, Google/Email flows, TOTP 2FA (`lib/totp.js`), rate limiting (`lib/rateLimit.js`), and SHA-256 hashed Personal Access Tokens (`Bearer vh_...`) with scopes (`lib/tokenScopes.js`). |
| **💻 Developer CLI** | Command-line client (`packages/cli/bin/vh.js`) for terminal-first repository workflows. |

---

## 🏗️ Architecture

```mermaid
graph LR
    A[React + Vite Frontend<br/>packages/web] -->|REST API + vh_session| B[Express Backend<br/>packages/server]
    A <-->|Realtime Socket.io| B
    C[VersionHub CLI<br/>packages/cli] -->|Bearer vh_... PAT / Git HTTP| B
    B -->|Prisma ORM| D[(PostgreSQL)]
    B -->|Objects & Refs| E[Bare Git Engine<br/>packages/engine]
    E --> F[(STORAGE_ROOT)]
```

### Monorepo Structure

```text
VersionHub/
├── docs/
│   └── assets/                 # README screenshots (landing.png, profile.png, repo.png)
├── packages/
│   ├── cli/                    # Terminal client (bin/vh.js)
│   ├── engine/                 # Custom Git object & ref store (index.js, objects.js, store.js)
│   ├── server/                 # Express API, Prisma ORM, Git HTTP, Realtime & CI
│   │   ├── prisma/             # schema.prisma & PostgreSQL migrations
│   │   ├── scripts/            # repair-forks.js, test-mail.js
│   │   ├── src/
│   │   │   ├── lib/            # ci, config, demoSeed, git, mailer, notifications, prisma,
│   │   │   │                   # rateLimit, realtime, storage, tokenScopes, totp, webhooks
│   │   │   ├── middleware/     # auth.js, repoAccess.js
│   │   │   └── routes/         # auth, commit, discussions, editor, gitHttp, invites,
│   │   │                       # issues, orgs, platform, repo, reviews, search, sync, token, workspace
│   │   └── test/               # authChecks, rateLimit, realtime, tokenScopes tests
│   └── web/                    # React + Vite + Tailwind CSS frontend
│       └── src/
│           ├── components/     # layout/, profile/ (Avatar3DPicker, ContributionGraph), repo/, ui/
│           ├── layouts/        # RepoLayout.jsx
│           ├── lib/            # api.js, avatarPresets.js, socket.js
│           └── pages/          # Landing, Auth, Dashboard, Explore, Search, Orgs, Profile,
│                               # RepoFiles, Commit, MergeRoom, LiveEditor, GlobalCollab,
│                               # Invite, EmailAction, Settings
├── render.yaml                 # Render deployment blueprint
└── package.json                # Monorepo root scripts
```

---

## 🚀 Quick Start

### 1. Clone & install

```bash
git clone https://github.com/PATRIKA-123/VersionHub.git
cd VersionHub
npm install
```

### 2. Configure environment variables

Create `packages/server/.env` (never commit `.env` files to Git):

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/versionhub"
SESSION_SECRET="your-secure-random-secret"
STORAGE_ROOT="./storage"
FRONTEND_URL="http://localhost:5173"
PORT=4000

# Optional: Google OAuth & Email
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
```

### 3. Run database migrations

```bash
cd packages/server
npx prisma migrate dev
```

### 4. Start development servers

```bash
# Terminal 1 — Backend API
cd packages/server && npm run dev

# Terminal 2 — Frontend Web App
cd packages/web && npm run dev
```

### 5. Run backend tests

```bash
cd packages/server && npm test
```

---

## ☁️ Live Deployment (Render)

Both the frontend and backend are hosted on Render via `render.yaml`:

* **Live URL:** <https://versionhub.onrender.com>

---

## 🛡️ Repo Hygiene & Security

* Keep `.env`, credentials, and raw `vh_...` tokens out of version control.
* Ensure `packages/server/storage/` is ignored in `.gitignore` (`git rm -r --cached packages/server/storage`).
* Personal Access Tokens are stored exclusively as SHA-256 hashes.

---

<div align="center">

<!-- Animated Footer Banner --> <img src="https://capsule-render.vercel.app/api?type=waving&color=0:2DD4BF,50:8B5CF6,100:0B0E14&height=120&section=footer" width="100%" alt="VersionHub Footer" />

**Built with 💜 by [@PATRIKA-123](https://github.com/PATRIKA-123)**

</div>