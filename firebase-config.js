// ============================================================
//  firebase-config.js
//  Shared Firebase initialisation used by BOTH the Storefront
//  and the Admin Dashboard.
//
//  HOW TO SET UP:
//  1. Go to https://console.firebase.google.com
//  2. Create (or open) your project.
//  3. Click the "</>" (Web) icon to register a web app.
//  4. Copy the firebaseConfig object values into the
//     placeholders below.
//  5. Enable Firestore and Authentication (Email/Password)
//     in the Firebase console.
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore }   from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth }        from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getAnalytics }   from "https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js";

const firebaseConfig = {
  apiKey:            "AIzaSyDHaLEHawesKVe9UakSnKPQyVoqCc718g0",
  authDomain:        "rinobi-792c8.firebaseapp.com",
  projectId:         "rinobi-792c8",
  storageBucket:     "rinobi-792c8.firebasestorage.app",
  messagingSenderId: "609008702727",
  appId:             "1:609008702727:web:946b6f4e806b613d4ce1a2",
  measurementId:     "G-13SR1M2XCW"
};

const app       = initializeApp(firebaseConfig);
const db        = getFirestore(app);
const auth      = getAuth(app);
const analytics = getAnalytics(app);

export { app, db, auth, analytics };
