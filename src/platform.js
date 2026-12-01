// EndDay Reports platform settings shared by the browser and the server functions.
// Pure data — safe to import from Cloudflare Functions.

// The built-in super admin for the /compare dashboard. It approves people and
// maps them to restaurants. The email must be verified before it gets access,
// so nobody else can claim it by signing up with this address first.
// Extra super admins can still be added with the optional SUPER_ADMIN_EMAILS setting.
export const SUPER_ADMIN_EMAIL = "admin@enddayreports.com";
