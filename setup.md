# Revu (Firebase version) – setup in 6 steps

Everything runs in the browser and Firebase, so it works on Netlify with no server.

## 1. Create the Firebase project
console.firebase.google.com → Add project → name it (e.g. revu) → turn Google Analytics off → Create.

## 2. Turn on login
Build → Authentication → Get started → Sign-in method tab:
- Enable **Email/Password** → Save
- Enable **Google** → choose your support email → Save

## 3. Allow your website
Authentication → Settings → **Authorized domains** → Add domain → `reviewverse20.netlify.app`
(`localhost` is already there for testing on your computer.)

## 4. Create the database and rules
Build → Firestore Database → Create database → pick a region near you (e.g. asia-south1 Mumbai) → **Production mode** → Enable.
Then open the **Rules** tab, delete everything, paste the full contents of `firestore.rules`, and click **Publish**.

## 5. Connect the app
Project settings (gear icon) → General → Your apps → click the Web icon `</>` → give it a nickname → Register app.
Copy the values from `firebaseConfig` into `firebase-config.js` (apiKey, authDomain, projectId, appId).

## 6. Put it online
Netlify → your site → **Deploys** → drag the whole folder (index.html, app.js, firebase-config.js) onto the deploy box.
Open https://reviewverse20.netlify.app

## Test on your computer first (optional)
Google login needs http, not a file. In this folder run `npx serve` and open the address it shows,
or use the VS Code "Live Server" extension.

## Notes
- No indexes are needed. Photos are shrunk in the browser and stored inside the post, so Firebase Storage (paid) is not needed.
- Search looks through the latest 100 products. "Following" shows up to 30 people you follow.
- Firestore free plan limits: 50k reads and 20k writes per day, plenty for a student project.
