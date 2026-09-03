# KishanRahat

KishanRahat is a multilingual marketplace and AI voice assistant platform for farmers, bulk buyers, retailers/consumers, and logistics providers.

> **Phase 1** — Foundation and initial UI. This is a work in progress. No real payments, escrow, marketplace transactions, or AI voice execution are implemented yet.

## Four Main Modules

1. 👨‍🌾 **Farmer** — plus the main AI voice assistant (future phase)
2. 🏪 **Bulk Buyer**
3. 🛒 **Retailer / Consumer**
4. 🚚 **Logistics**

## Project Structure

```
KishanRahat/
├── client/          # React + Vite frontend
├── server/          # Node.js + Express backend
├── shared/          # Shared code (i18n translations)
├── .env.example     # Environment variable template
├── .gitignore
├── KISHANRAHAT_SPEC.md
├── package.json     # npm workspaces
└── README.md
```

## Tech Stack

- React + Vite (frontend)
- Node.js + Express (backend)
- MongoDB Atlas + Mongoose (database)
- Centralized i18n/multilingual architecture (English + Hindi)
- REST APIs

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

Copy `.env.example` to `.env` at the project root and fill in your values.

```bash
cp .env.example .env
```

### 3. Start the backend

```bash
npm run dev:server
```

The server runs on `http://localhost:5000` and exposes `GET /api/health`.

### 4. Start the frontend

```bash
npm run dev:client
```

The app runs on `http://localhost:5173`.

## Environment Security

- Real secrets live only in `.env`, which is ignored by Git.
- Never put real credentials into `.env.example` or commit `.env`.

## Phase 1 Scope

Implemented:
- Project foundation (npm workspaces)
- React + Vite frontend with clean, low-literacy-friendly UI
- Global header with language selector (English / Hindi)
- Home page with four large module cards
- Module entry pages (`/farmer`, `/buyer`, `/retailer`, `/logistics`)
- Farmer dashboard placeholder UI
- Centralized i18n architecture
- Express backend with `GET /api/health`
- MongoDB/Mongoose connection architecture

Not yet implemented (later phases):
- Real authentication / JWT / password hashing
- Full AI voice assistant
- Real payments and escrow
- Marketplace transactions
- Logistics GPS tracking
- Dispute handling
- Admin processing
