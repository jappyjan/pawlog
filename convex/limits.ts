/** Limits shared by the server's checks and the client's forms. */

/** Days before this are typing mistakes ("0202-05-03"); the long-term views ignore them. */
export const EARLIEST_DAY = "2000-01-01";
export const EARLIEST_AT = Date.UTC(2000, 0, 1);

/** Planned length of a food trial or a reintroduction. */
export const TRIAL_MAX_WEEKS = 26;
