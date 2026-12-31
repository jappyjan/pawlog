/** Every tunable number of the long-term analysis, in one place. */

/** Days in the summary window ("last 4 weeks"). */
export const SUMMARY_DAYS = 28;
/** Logged days needed for an average on the summary. */
export const MIN_DAYS_AVERAGE = 5;
/** Logged days needed per side of a comparison. */
export const MIN_DAYS_SIDE = 7;
/** Weigh-in days needed per side of a weight comparison. */
export const MIN_WEIGHINS_SIDE = 2;

/** Meaningful change of the average daily worst behaviour severity (0–3). */
export const BEHAVIOUR_CHANGE = 0.3;
/** A behaviour averaging this much or more is worth watching even when unchanged. */
export const BEHAVIOUR_HIGH = 1.5;
/** A change this large is called "much better". */
export const BEHAVIOUR_MUCH = 0.8;
/** Meaningful change of the average stool score (1–7). */
export const STOOL_SCORE_CHANGE = 0.5;
/** Meaningful change of the share of loose days (0–1). */
export const LOOSE_SHARE_CHANGE = 0.15;
/** A share of loose days this high is worth watching even when unchanged. */
export const LOOSE_SHARE_HIGH = 0.25;
/** Below this share of loose days the stool is "mostly firm". */
export const LOOSE_SHARE_LOW = 0.1;
/** A day with a stool scored this or looser is a "loose day". */
export const LOOSE_SCORE = 5;
export const IDEAL_STOOL: readonly [number, number] = [2, 3];
/** The further from here, the worse a stool score. */
export const IDEAL_STOOL_CENTRE = (IDEAL_STOOL[0] + IDEAL_STOOL[1]) / 2;
/** A stool this loose is a warning sign on its own. */
export const WARNING_SCORE = 6;
/** Change of the walking minutes a day, as a share, that counts as more or less. */
export const WALKING_CHANGE = 0.15;
/** This share of the goal's walks a day is still enough, whatever the minutes do. */
export const WALK_GOAL_SHARE = 0.8;
export const DEFAULT_WALK_GOAL = 3;
/** Change of the calories a day, as a share, that counts as more or less. */
export const INTAKE_CHANGE = 0.05;
/** Meaningful weight change, as a share of body weight. */
export const WEIGHT_CHANGE_SHARE = 0.01;

/** Tries of a command that make up "now", and the ones before that they are compared with. */
export const TRAINING_WINDOW = 10;
/** Tries needed before a command is judged. */
export const TRAINING_MIN_TRIES = 3;
/** So many more or fewer first cues out of those tries count as a change. */
export const TRAINING_CHANGE = 2;

/** The weight trend is a line fitted over this many days… */
export const TREND_DAYS = 56;
/** …and needs this many weigh-in days… */
export const TREND_MIN_WEIGHINS = 3;
/** …spread over at least this many days. */
export const TREND_MIN_SPAN = 14;
/**
 * Slower than this (share of body weight per week) counts as flat: it is the meaningful
 * change of 1 % spread over four weeks.
 */
export const FLAT_PER_WEEK = WEIGHT_CHANGE_SHARE / 4;
/** An estimate further out than this is shown as "more than a year". */
export const MAX_ETA_DAYS = 364;
/** Losing faster than this per week is worth mentioning to the vet. */
export const FAST_LOSS_PER_WEEK = 0.02;
/** Losing more than this within four weeks without wanting to is worth mentioning. */
export const UNINTENDED_LOSS = 0.05;
/** Weigh-ins further apart than this are not joined by a line. */
export const WEIGHT_GAP_DAYS = 42;

/** Breaths a minute above this, asleep or at rest, are too many. One count can be higher in a healthy dog, so it asks for another. */
export const BREATHING_HIGH = 30;
/** Usual heartbeats a minute at rest by size. Tables differ, so these are their wider ends. */
export const PULSE_USUAL = { puppy: [120, 160], small: [90, 120], medium: [70, 110], large: [60, 100], unknown: [60, 120] } as const;
/** Lighter than the first is a small dog, heavier than the second a large one. */
export const SIZE_KG = [10, 25] as const;
/** Slower than this is too slow at any size. Below the tables' 60, which many healthy dogs undercut in their sleep. */
export const PULSE_LOW = 50;
export const PUPPY_DAYS = 365;
/** Change of a rate, as a share, that counts. A count of 30 seconds is itself only right to about a tenth. */
export const RATE_CHANGE = 0.25;
/** Days with a count needed per side of a comparison. */
export const MIN_RATE_DAYS_SIDE = 3;
/** Body condition scores from here up are heavy, and up to there thin. */
export const BODY_HEAVY = 7;
export const BODY_THIN = 3;
/** The body changes slowly, so its score stays valid for longer than the other signs. */
export const BODY_DAYS = 84;
/** Days, today included, on which a sign that stood out still calls for what to do about it; later it has to be checked again first. */
export const ACT_DAYS = 2;

/** Intake within ±this of the calorie goal counts as on goal. */
export const ON_GOAL = 0.05;
/** Usable marked days in the last 28 from which only marked days are used. */
export const MIN_MARKED_DAYS = 5;
export const DEFAULT_TREAT_LIMIT_PCT = 10;

/** Patterns: usable days needed in the with group and in the without group. */
export const MIN_PATTERN_DAYS = 15;
/** Separate exposure periods needed before anything can stand out. */
export const MIN_EPISODES = 3;
/** Uncorrected level for "possible". */
export const POSSIBLE_P = 0.05;
/** Family-wise level for "stands out", divided by the number of things compared. */
export const FAMILY_ALPHA = 0.1;
/** "Not exposed" needs food information on this share of the window's days (all, for short windows). */
export const KNOWN_SHARE = 0.8;
export const SHORT_WINDOW = 3;
/** On this share of the days with meals or more, a food is eaten "almost every day". */
export const ALMOST_EVERY_DAY = 0.8;

export const BEFORE_AFTER_DAYS = [14, 28, 56] as const;
export const BASELINE_DAYS = 28;
/** Substitute comparison when there is no baseline: first vs. latest two weeks. */
export const PHASE_DAYS = 14;
export const TRIAL_DEFAULT_WEEKS = 8;
export const REINTRO_DEFAULT_WEEKS = 2;

/** Food switches: a food is new when, over this many logged days before… */
export const SWITCH_ABSENT_DAYS = 14;
/** …it was eaten on no more than this many (a sample, a one-off)… */
export const SWITCH_MAX_BEFORE = 2;
/** …and established when it is on at least half of the following logged days. */
export const SWITCH_WINDOW = 14;
export const SWITCH_MIN_SHARE = 0.5;
export const SWITCH_MIN_DAYS = 4;
/** Logged days with main food needed before the first switch can be detected. */
export const SWITCH_MIN_HISTORY = 7;
/** A longer gap without logged food makes a switch date approximate. */
export const SWITCH_GAP_DAYS = 7;
/** Calendar days loaded before a view's range, so a switch near its start is still recognised. */
export const SWITCH_LOOKBACK_DAYS = 28;
/** A manual marker this close to a detected switch replaces it. */
export const MARKER_REPLACES_DAYS = 7;
