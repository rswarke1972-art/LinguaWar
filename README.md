# LinguaWar 🌍⚔️

**Conquer Languages. Defeat Rivals.**

Real-time multiplayer language learning battles — mobile-first, Firebase-powered, deployable to GitHub Pages.

## Features

- **4 battle modes:** Vocabulary Duel, Translation Race, Cultural Trivia, Survival Mode
- **5 languages:** Spanish, Japanese, Persian, Hindi, English
- **Realtime 1v1** via Firestore `onSnapshot`
- **Anonymous auth** + persistent XP, wins, ranks, leaderboard
- **Premium dark UI** optimized for phones (320px+)

## Quick Start

### 1. Create a Firebase project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Create a project → Add a **Web app**
3. Copy the `firebaseConfig` object

### 2. Enable services

| Service | Setting |
|---------|---------|
| **Authentication** | Enable **Anonymous** sign-in |
| **Firestore** | Create database (production mode is fine once rules are deployed) |

### 3. Configure the app

```bash
cp firebase-config.example.js firebase-config.js
```

Edit `firebase-config.js` with your real API keys.

### 4. Deploy Firestore rules

```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use --add YOUR_PROJECT_ID
npx -y firebase-tools@latest deploy --only firestore:rules
```

Or paste `firestore.rules` into **Firestore → Rules** in the console and publish.

### 5. Create Firestore index (matchmaking)

When you first click **Find Match**, Firebase may log a link to create a composite index. Create it for:

- Collection: `matchmaking`
- Fields: `status` (Ascending), `mode` (Ascending)

### 6. Run locally

Firebase Auth requires an authorized domain. For local testing:

```bash
npx serve .
# or: python -m http.server 8080
```

Add `localhost` under **Authentication → Settings → Authorized domains**.

### 7. Deploy to GitHub Pages

1. Push repo to GitHub
2. **Settings → Pages →** Deploy from `main` branch (root)
3. Add your `*.github.io` domain to Firebase **Authorized domains**

## File Structure

```
index.html          # App shell & screens
styles.css          # Mobile-first premium UI
questions.json      # Question bank (expand here)
firebase-config.js  # Your keys (gitignored)
firestore.rules     # Security rules
js/
  app.js            # Boot & routing
  firebase.js       # Firebase init
  auth.js           # Anonymous auth & profiles
  matchmaking.js    # Find / join rooms
  game.js           # Match sync & scoring
  ui.js             # DOM & screens
  leaderboard.js    # Global rankings
  questions.js      # Question picker
  mobile.js         # Touch & overflow helpers
```

## Firestore Collections

| Collection | Purpose |
|------------|---------|
| `players/{uid}` | Profile, XP, wins, rank, online |
| `matchmaking/{roomId}` | Waiting rooms |
| `matches/{matchId}` | Live game state |
| `leaderboard/{uid}` | Top players by XP |

## Testing Multiplayer

1. Open the game in **two browsers** (or normal + incognito)
2. Complete onboarding on both with different usernames
3. Select the **same mode** on both → **Find Match**
4. One creates a room; the other joins automatically

## Ranks

| XP | Rank |
|----|------|
| 0–99 | Bronze Linguist 🥉 |
| 100–299 | Silver Speaker 🥈 |
| 300–599 | Golden Polyglot 🥇 |
| 600–999 | Master Interpreter 👑 |
| 1000+ | Language Emperor 🌍 |

## License

MIT — build and conquer freely.
