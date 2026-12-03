import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyA_cJIB_SdxuZ5UsCTEh6Ie-RiEPiX-IlM",
  authDomain: "evaa-666b4.firebaseapp.com",
  projectId: "evaa-666b4",
  storageBucket: "evaa-666b4.firebasestorage.app",
  messagingSenderId: "311015379687",
  appId: "1:311015379687:web:4763c2b933f35695700842",
  measurementId: "G-BDZH293Q24"
};

// Initialize Firebase without duplicate app errors
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Explicit collection references matching db
export const reelsCollection = collection(db, 'reels');
export const postsCollection = collection(db, 'posts');

export default db;
