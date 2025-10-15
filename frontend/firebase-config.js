import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: "AIzaSyB9-TI2aoFRr8yVImTdG7yVhW7YNbvDTCA",
  authDomain: "cloud-storage-project-304c0.firebaseapp.com",
  projectId: "cloud-storage-project-304c0",
  storageBucket: "cloud-storage-project-304c0.firebasestorage.app",
  messagingSenderId: "373757369777",
  appId: "1:373757369777:web:cbd0a126beabd5e0993190",
  measurementId: "G-LWRDDTQZNN"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app);