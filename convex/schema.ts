import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const eventType = v.union(
  v.literal("walk"),
  v.literal("pee"),
  v.literal("poop"),
  v.literal("meal"),
  v.literal("weight"),
  v.literal("medication"),
  v.literal("vet"),
  v.literal("symptom"),
  v.literal("note"),
  v.literal("vitals"),
);

export const repeat = v.union(
  v.literal("none"),
  v.literal("daily"),
  v.literal("weekly"),
  v.literal("monthly"),
  v.literal("yearly"),
  v.literal("everyNDays"),
);

export const docCategory = v.union(
  v.literal("vaccination"),
  v.literal("vet"),
  v.literal("insurance"),
  v.literal("registration"),
  v.literal("pedigree"),
  v.literal("receipt"),
  v.literal("other"),
);

export const stoolColor = v.union(
  v.literal("brown"),
  v.literal("yellow"),
  v.literal("green"),
  v.literal("black"),
  v.literal("red"),
  v.literal("grey"),
);

export const stoolFlag = v.union(
  v.literal("mucus"),
  v.literal("blood"),
  v.literal("worms"),
  v.literal("straining"),
  v.literal("foreign"),
);

/** Optional stool details, used on poop events and on walks where the dog pooped. */
export const stoolFields = {
  stoolScore: v.optional(v.number()), // 1–7 fecal score (1 hard … 2 ideal … 7 watery)
  stoolColor: v.optional(stoolColor),
  stoolFlags: v.optional(v.array(stoolFlag)),
};

/** A health check: what can be counted, seen or felt on a resting dog without any device. All optional. */
export const vitals = v.object({
  breathing: v.optional(v.number()), // breaths a minute
  pulse: v.optional(v.number()), // heartbeats a minute
  gums: v.optional(v.union(v.literal("pink"), v.literal("pale"), v.literal("blue"), v.literal("red"), v.literal("yellow"))),
  refill: v.optional(v.union(v.literal("fast"), v.literal("slow"))), // how soon a pressed gum is pink again; slow = 2 s or longer
  skin: v.optional(v.union(v.literal("fast"), v.literal("slow"))), // how soon a lifted fold of skin lies flat
  energy: v.optional(v.union(v.literal("normal"), v.literal("low"), v.literal("veryLow"))),
  thirst: v.optional(v.union(v.literal("less"), v.literal("normal"), v.literal("more"))),
  body: v.optional(v.number()), // 1–9 body condition score (1 thin … 4–5 ideal … 9 obese)
});

export const docFile = v.object({
  storageId: v.id("_storage"),
  name: v.string(),
  contentType: v.optional(v.string()),
  size: v.optional(v.number()),
});

export const foodUnit = v.union(
  v.literal("g"),
  v.literal("piece"),
  v.literal("cup"),
  v.literal("can"),
  v.literal("scoop"),
);

export const foodKind = v.union(
  v.literal("dry"),
  v.literal("wet"),
  v.literal("raw"),
  v.literal("fresh"),
  v.literal("treat"),
  v.literal("supplement"),
  v.literal("other"),
);

export const mealItem = v.object({
  foodId: v.optional(v.id("foods")),
  name: v.string(),
  qty: v.optional(v.number()),
  unit: v.optional(foodUnit),
  kcal: v.optional(v.number()),
});

export const mealFields = {
  mealName: v.optional(v.string()), // from a saved meal, e.g. "Breakfast"
  mealKind: v.optional(v.union(v.literal("meal"), v.literal("treat"))),
  items: v.optional(v.array(mealItem)),
  kcal: v.optional(v.number()), // total, derived from items
  appetite: v.optional(v.union(v.literal("all"), v.literal("most"), v.literal("some"), v.literal("none"))),
};

export const routineType = v.union(v.literal("meal"), v.literal("walk"), v.literal("potty"), v.literal("other"));

/** How the dog responded to one try of a command: 2 = on the first cue, 1 = needed help, 0 = didn't. */
export const trainingResult = v.union(v.literal(0), v.literal(1), v.literal(2));

/** How bad a tracked behaviour (paw licking, scratching, …) was: 0 = not at all … 3 = severe. */
export const behaviourSeverity = v.union(v.literal(0), v.literal(1), v.literal(2), v.literal(3));

/** Body measurements in cm, for picking clothing sizes. */
export const dogMeasurements = v.object({
  neck: v.optional(v.number()),
  chest: v.optional(v.number()),
  waist: v.optional(v.number()),
  back: v.optional(v.number()),
  frontLeg: v.optional(v.number()),
  pawWidth: v.optional(v.number()),
});

export const goalDirection = v.union(v.literal("lose"), v.literal("gain"), v.literal("maintain"));
export const trialMode = v.union(v.literal("only"), v.literal("avoid"));
export const trialConclusion = v.union(v.literal("cameBack"), v.literal("noChange"), v.literal("unclear"));

/** Days between two questions about the behaviours; 0 = never ask. */
export const askEvery = v.union(v.literal(0), v.literal(1), v.literal(2), v.literal(3));

/** Push text in every supported language; each recipient gets theirs. */
export const localized = v.object({ en: v.string(), de: v.string() });

export default defineSchema({
  users: defineTable({
    name: v.optional(v.string()),
    username: v.optional(v.string()),
    notifyActivity: v.optional(v.boolean()),
    notifyQuestions: v.optional(v.boolean()), // pushes asking about behaviours; unset = on
    locale: v.optional(v.union(v.literal("en"), v.literal("de"))),
  }),

  households: defineTable({
    name: v.string(),
    inviteCode: v.string(),
    createdBy: v.id("users"),
    timezone: v.optional(v.string()), // days of the long-term views; set from the first member's device
  }).index("by_invite_code", ["inviteCode"]),

  memberships: defineTable({
    householdId: v.id("households"),
    userId: v.id("users"),
  })
    .index("by_user", ["userId"])
    .index("by_household", ["householdId"])
    .index("by_household_user", ["householdId", "userId"]),

  dogs: defineTable({
    householdId: v.id("households"),
    name: v.string(),
    breed: v.optional(v.string()),
    sex: v.optional(v.union(v.literal("male"), v.literal("female"))),
    neutered: v.optional(v.boolean()),
    birthDate: v.optional(v.string()), // YYYY-MM-DD
    color: v.optional(v.string()),
    microchip: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
    insurance: v.optional(v.string()),
    vetName: v.optional(v.string()),
    vetPhone: v.optional(v.string()),
    food: v.optional(v.string()),
    notes: v.optional(v.string()),
    photoId: v.optional(v.id("_storage")),
    walkGoalPerDay: v.optional(v.number()),
    kcalGoalPerDay: v.optional(v.number()),
    goalDirection: v.optional(goalDirection),
    goalWeightMinKg: v.optional(v.number()),
    goalWeightMaxKg: v.optional(v.number()),
    treatLimitPct: v.optional(v.number()), // share of calories, default 10
    measurements: v.optional(dogMeasurements),
    ask: v.optional(v.object({ every: askEvery, time: v.string() })), // when to ask about behaviours; unset = DEFAULT_ASK
    // Live walk shared between household members
    walkStartedAt: v.optional(v.number()),
    walkStartedBy: v.optional(v.id("users")),
  }).index("by_household", ["householdId"]),

  events: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    type: eventType,
    at: v.number(),
    byUserId: v.id("users"),
    durationMin: v.optional(v.number()),
    distanceKm: v.optional(v.number()),
    pee: v.optional(v.boolean()),
    poop: v.optional(v.boolean()),
    // Legacy (pre stool score); read-only.
    poopQuality: v.optional(
      v.union(v.literal("hard"), v.literal("normal"), v.literal("soft"), v.literal("diarrhea")),
    ),
    ...stoolFields,
    ...mealFields,
    weightKg: v.optional(v.number()),
    vitals: v.optional(vitals),
    medicationId: v.optional(v.id("medications")),
    amount: v.optional(v.string()),
    notes: v.optional(v.string()),
  })
    .index("by_dog_at", ["dogId", "at"])
    .index("by_dog_type_at", ["dogId", "type", "at"])
    .index("by_medication_at", ["medicationId", "at"]),

  foods: defineTable({
    householdId: v.id("households"),
    name: v.string(),
    brand: v.optional(v.string()),
    kind: foodKind,
    unit: foodUnit,
    kcalPer: v.optional(v.number()), // kcal per 100 g when unit is "g", otherwise per unit
    defaultQty: v.optional(v.number()),
    notes: v.optional(v.string()),
    archived: v.boolean(),
    ingredients: v.optional(v.array(v.string())), // unset = not tagged, [] = none of the listed
    deleted: v.optional(v.boolean()), // hidden everywhere, kept so past meals stay resolvable
  }).index("by_household", ["householdId"]),

  // Saved meals per dog, e.g. "Breakfast" = 120 g kibble + 1 scoop topper.
  meals: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    name: v.string(),
    items: v.array(mealItem),
    kcal: v.optional(v.number()),
    order: v.number(),
  }).index("by_dog", ["dogId"]),

  // Recurring daily routine per dog (feeding, walk, potty break, …); each one pushes the household.
  routines: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    type: routineType,
    times: v.optional(v.array(v.string())), // "HH:MM" local times in `timezone`, sorted
    time: v.optional(v.string()), // legacy single time; read via timesOf()
    timezone: v.string(),
    days: v.optional(v.array(v.number())), // weekdays 0 (Sun) … 6 (Sat); unset = every day
    notifyBefore: v.number(), // minutes before `time` to send the push (0 = on time)
    mealId: v.optional(v.id("meals")), // meal routines: the saved meal to give, e.g. "Breakfast"
    label: v.optional(v.string()), // custom name; required for "other"
    enabled: v.boolean(),
    nextNotifyAt: v.optional(v.number()),
    scheduledJobId: v.optional(v.id("_scheduled_functions")),
  }).index("by_dog", ["dogId"]),

  // Commands a dog is learning (sit, come, …); each logged try is a trainingLogs row.
  trainingCommands: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    name: v.string(),
    cue: v.optional(v.string()), // word / hand signal actually used
    notes: v.optional(v.string()),
    archived: v.boolean(),
  }).index("by_dog", ["dogId"]),

  trainingLogs: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    commandId: v.id("trainingCommands"),
    at: v.number(),
    byUserId: v.id("users"),
    result: trainingResult,
    notes: v.optional(v.string()),
  })
    .index("by_dog_at", ["dogId", "at"])
    .index("by_command_at", ["commandId", "at"]),

  // Behaviours watched over time (paw licking, scratching, …); each observation is a behaviourLogs row.
  behaviours: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    name: v.string(),
    notes: v.optional(v.string()),
    archived: v.boolean(),
  }).index("by_dog", ["dogId"]),

  behaviourLogs: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    behaviourId: v.id("behaviours"),
    at: v.number(),
    byUserId: v.id("users"),
    severity: behaviourSeverity,
    notes: v.optional(v.string()),
  })
    .index("by_dog_at", ["dogId", "at"])
    .index("by_behaviour_at", ["behaviourId", "at"]),

  // The latest question about a dog's behaviours; the next one replaces it. Answers are behaviourLogs.
  behaviourQuestions: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    day: v.string(), // YYYY-MM-DD it is about, in `timezone`
    at: v.number(), // when it was asked
    timezone: v.string(), // the household's at that time
    behaviourIds: v.array(v.id("behaviours")),
    askedOn: v.array(v.object({ behaviourId: v.id("behaviours"), day: v.string() })), // when each was last asked about, longest ago first, so they take turns
    unsure: v.array(v.object({ userId: v.id("users"), behaviourId: v.id("behaviours") })), // who said "don't know" to what
  }).index("by_dog", ["dogId"]),

  medications: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    name: v.string(),
    dosage: v.optional(v.string()),
    notes: v.optional(v.string()),
    active: v.boolean(),
    endsOn: v.optional(v.string()), // YYYY-MM-DD, last day of the course (inclusive)
    endsAt: v.optional(v.number()), // when the course ends (end of endsOn, or the moment it was finished)
    startedOn: v.optional(v.string()), // YYYY-MM-DD
    // approximate: paused before pauses were recorded, so `from` is only the last known dose
    pauses: v.optional(v.array(v.object({ from: v.number(), to: v.optional(v.number()), approximate: v.optional(v.boolean()) }))),
  }).index("by_dog", ["dogId"]),

  reminders: defineTable({
    householdId: v.id("households"),
    dogId: v.optional(v.id("dogs")),
    medicationId: v.optional(v.id("medications")),
    title: v.string(),
    notes: v.optional(v.string()),
    dueAt: v.number(),
    timezone: v.string(),
    repeat,
    intervalDays: v.optional(v.number()),
    endsAt: v.optional(v.number()), // repeating reminders stop after this instant
    done: v.boolean(),
    createdBy: v.id("users"),
    scheduledJobId: v.optional(v.id("_scheduled_functions")),
  })
    .index("by_household_done_due", ["householdId", "done", "dueAt"])
    .index("by_medication", ["medicationId"]),

  documents: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    title: v.string(),
    category: docCategory,
    files: v.optional(v.array(docFile)), // one document can hold several files
    // Legacy single-file fields (migrated into `files` by documents:migrateFiles).
    storageId: v.optional(v.id("_storage")),
    contentType: v.optional(v.string()),
    size: v.optional(v.number()),
    date: v.optional(v.string()), // YYYY-MM-DD issued
    expiresOn: v.optional(v.string()), // YYYY-MM-DD
    notes: v.optional(v.string()),
    uploadedBy: v.id("users"),
  }).index("by_dog", ["dogId"]),

  // A day whose food was logged completely. One row per dog and day.
  dayMarks: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    day: v.string(), // YYYY-MM-DD
    byUserId: v.id("users"),
  }).index("by_dog_day", ["dogId", "day"]),

  trials: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    mode: trialMode,
    ingredients: v.array(v.string()),
    start: v.string(), // YYYY-MM-DD
    weeks: v.number(),
    note: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("finished"), v.literal("stopped")),
    endedOn: v.optional(v.string()),
    conclusion: v.optional(trialConclusion),
    endNote: v.optional(v.string()),
    reintros: v.array(v.object({ id: v.string(), ingredients: v.array(v.string()), start: v.string(), weeks: v.number() })),
    manualSlips: v.array(v.object({ id: v.string(), day: v.string(), text: v.string() })),
    ignoredSlips: v.array(v.string()), // ids of meal events the household says were no slip
  }).index("by_dog", ["dogId"]),

  // "Changed food" markers added by hand, and detected switches the household dismissed.
  foodChanges: defineTable({
    householdId: v.id("households"),
    dogId: v.id("dogs"),
    kind: v.union(v.literal("marker"), v.literal("dismissed")),
    day: v.string(),
    foodId: v.optional(v.id("foods")),
    foodName: v.optional(v.string()),
    previous: v.optional(v.string()),
    note: v.optional(v.string()),
    key: v.optional(v.string()), // dismissed: which foods the detected switch was to
  }).index("by_dog", ["dogId"]),

  pushSubscriptions: defineTable({
    userId: v.id("users"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
  })
    .index("by_user", ["userId"])
    .index("by_endpoint", ["endpoint"]),
});
