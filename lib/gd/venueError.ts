// One error type for every venue, so a route can tell a venue's own answer ("This market is closed.")
// from a bug, whichever venue gave it. Safe to import anywhere; it carries no secrets.
export class VenueError extends Error {
  constructor(message: string, public code = 'venue_error', public status = 502) { super(message); }
}
