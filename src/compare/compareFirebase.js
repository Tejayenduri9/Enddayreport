// The compare dashboard always signs people in to the platform Firebase project
// (Spice's), whichever restaurant build it ships in. Sales for every restaurant
// are fetched through the server (functions/compare-api), never directly.
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { restaurants } from "../restaurants.js";

const app = initializeApp(restaurants.spice.firebase, "compare");
export const auth = getAuth(app);
