/* eslint-disable no-undef */
import { restaurants } from './restaurants.js'
import spiceLogo from './assets/logo.png'
import karavalliLogo from './assets/Karavalli.png'

// Logo map — add a new entry here whenever you add a restaurant to restaurants.js
const logos = {
  spice: spiceLogo,
  karavalli: karavalliLogo,
}

const key = typeof __RESTAURANT__ !== 'undefined' ? __RESTAURANT__ : 'spice'
const data = restaurants[key] ?? restaurants.spice

export const restaurantName = data.name
export const restaurantSubtitle = data.subtitle
export const restaurantLogo = logos[key] ?? logos.spice
export const restaurantTheme = data.theme
// Sales tax, as a number for the maths (0.07) and as text for labels ("7%").
export const restaurantTaxRate = data.taxRate
export const restaurantTaxLabel = `${Number((data.taxRate * 100).toFixed(3))}%`
export const firebaseConfig = data.firebase
export const OWNER_UIDS = data.ownerUids
// Day of week the restaurant is closed (0=Sun … 6=Sat), or null if open daily.
// Excluded from the weekly report so a closed day never shows as a missing day.
export const restaurantClosedDay = data.closedDay ?? null
