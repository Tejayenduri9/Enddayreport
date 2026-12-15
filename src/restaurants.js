/**
 * Master config for every restaurant. Pure data — no asset imports here
 * (logos are wired up in restaurantConfig.js so Cloudflare Functions
 * can safely import this file without a PNG loader).
 *
 * To add a new restaurant:
 *   1. Add its logo to src/assets/ and wire it in restaurantConfig.js
 *   2. Add an entry here (including its own taxRate)
 *   3. Create .env.<key> with VITE_OWNER_EMAILS, VITE_PAGE_PIN, VITE_REPORT_PIN
 *   4. Add a Cloudflare Pages project with build command: npm run build:<key>
 *   5. Add "build:<key>" script to package.json
 */
export const restaurants = {
  spice: {
    name: 'Spice Malabar',
    subtitle: 'Daily Sales Report',
    taxRate: 0.07, // sales tax: 7%
    closedDay: 1, // Monday (0=Sun, 1=Mon, ... 6=Sat) — excluded from the weekly report
    theme: {
      primary: [196, 82, 0],    // burnt orange — header, footer, banner
      secondary: [26, 61, 43],  // deep green  — section headers, bold rows
    },
    firebase: {
      apiKey: 'AIzaSyCTA4j83zlxBSU3lrXiL43LxQpM7QB1ZKA',
      authDomain: 'invoice-bded6.firebaseapp.com',
      projectId: 'invoice-bded6',
      storageBucket: 'invoice-bded6.firebasestorage.app',
      messagingSenderId: '1072275972159',
      appId: '1:1072275972159:web:773cb82812c1bf3308188a',
    },
    ownerUids: ['XCzpfJgupafGt3kYdvxWnzTHcxu2'],
  },
  karavalli: {
    name: 'Karavalli',
    subtitle: 'Daily Report',
    taxRate: 0.08, // sales tax: 8%
    closedDay: 2, // Tuesday (0=Sun, 1=Mon, ... 6=Sat) — excluded from the weekly report
    theme: {
      primary: [12, 38, 85],     // deep navy — header, footer, banner
      secondary: [185, 148, 22], // rich gold — section headers, bold rows
      accent: [255, 213, 60],    // bright gold — text on colored backgrounds
    },
    firebase: {
      apiKey: 'AIzaSyDzLLdmpWb3ygeITIl_3qNAsyDQ8WoGsEo',
      authDomain: 'karavalli-7eae2.firebaseapp.com',
      projectId: 'karavalli-7eae2',
      storageBucket: 'karavalli-7eae2.firebasestorage.app',
      messagingSenderId: '466622468225',
      appId: '1:466622468225:web:d1efb54c424b8de8e87d80',
    },
    ownerUids: ['pRvZaGOEAMhufvxeUGvJeb3O0xF3'],
  },
}
