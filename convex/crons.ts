import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Every quarter of an hour, on the clock: the times a question can be set to (ASK_STEP_MINUTES), in every timezone.
crons.cron("ask about behaviours", "*/15 * * * *", internal.questions.askAll, {});

export default crons;
