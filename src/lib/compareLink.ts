/** "Before and after", opened on one change. */
export const compareLink = (change?: string) => (change ? `/compare?change=${encodeURIComponent(change)}` : "/compare");
