// Fills a LOCAL Convex deployment with three made-up dogs, for trying the long-term views:
//   node scripts/seed-synthetic.mjs [convexUrl] [--basic]
// Refuses anything that is not on this machine. --basic only uses functions older versions
// also have, to check that a new schema accepts their documents.
import { ConvexHttpClient } from "convex/browser";
import { anyApi as api } from "convex/server";

process.env.TZ = "Europe/Berlin";
const args = process.argv.slice(2);
const basic = args.includes("--basic");
const url = args.find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:3210";
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
  console.error(`Refusing to seed ${url}: only a local deployment (127.0.0.1 or localhost) may be seeded.`);
  process.exit(1);
}

const client = new ConvexHttpClient(url);
/** A busy machine can run a local mutation past its time limit; nothing was written then. */
async function call(fn, a, options) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await client.mutation(fn, a, options);
    } catch (e) {
      if (attempt < 8 && String(e.message).includes("Token expired")) {
        await refresh();
        continue;
      }
      if (attempt >= 8 || !String(e.message).includes("timed out")) throw e;
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
}
const username = `demo-${Math.random().toString(36).slice(2, 7)}`;
const password = "correct horse battery staple";
// Access tokens live about a minute; the refresh token gets the next one.
let refreshToken;
let authenticatedAt = 0;
async function authenticate(fn, a) {
  const r = await call(fn, a);
  if (!r.tokens) throw new Error(`Sign-in failed: ${JSON.stringify(r)}`);
  client.setAuth(r.tokens.accessToken);
  refreshToken = r.tokens.refreshToken;
  authenticatedAt = Date.now();
}
const refresh = () => {
  client.clearAuth();
  return authenticate(api.auth.refreshSession, { refreshToken });
};
const keepSignedIn = () => Date.now() - authenticatedAt > 20_000 && refresh();
await authenticate(api.auth.signUpWithUsernamePassword, { username, password });
console.log(`Sign in as ${username} / ${password}`);
await call(api.users.setName, { name: "Demo" });
await call(api.households.create, { name: "Demo pack" });
const m = async (fn, a) => {
  await keepSignedIn();
  return call(fn, a);
};

// The same data every run.
let state = 7;
const random = () => ((state = (state * 48271) % 2147483647) / 2147483647);
const chance = (p) => random() < p;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const now = new Date();
/** `ago` days before today at hh:mm; null when that is still to come. */
function at(ago, hour, minute = 0) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago, hour, minute);
  return d.getTime() <= now.getTime() ? d.getTime() : null;
}
const day = (ago) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago, 12);
  return new Intl.DateTimeFormat("en-CA").format(d);
};

const queue = [];
const later = (fn, a) => queue.push([fn, a]);
async function flush() {
  for (let i = 0; i < queue.length; i += 6) {
    await keepSignedIn();
    await Promise.all(queue.slice(i, i + 6).map(([fn, a]) => call(fn, a, { skipQueue: true })));
  }
  queue.length = 0;
}
const log = (dogId, type, when, extra = {}) => when !== null && later(api.events.log, { dogId, type, at: when, ...extra });

// Foods, shared by the household
const food = async (name, kind, ingredients, kcalPer, defaultQty, unit = "g") => ({
  id: await m(api.foods.create, { name, kind, unit, kcalPer, defaultQty, ...(basic || ingredients === undefined ? {} : { ingredients }) }),
  name,
  unit,
  kcalPer,
});
const item = (f, qty) => ({
  foodId: f.id,
  name: f.name,
  qty,
  unit: f.unit,
  ...(f.kcalPer === undefined ? {} : { kcal: Math.round(f.unit === "g" ? (f.kcalPer * qty) / 100 : f.kcalPer * qty) }),
});

const chickenKibble = await food("Farmyard Chicken", "dry", ["chicken", "rice"], 370, 110);
const salmonKibble = await food("River Salmon", "dry", ["salmon", "potato"], 360, 110);
const turkeyWet = await food("Meadow Turkey", "wet", ["turkey", "rice"], 110, 400);
const roo = await food("Outback Kangaroo", "dry", ["kangaroo", "potato"], 350, 115);
const rooTreat = await food("Kangaroo strip", "treat", ["kangaroo"], 28, 1, "piece");
const chickenChew = await food("Crunchy chew", "treat", ["chicken"], 45, 1, "piece");
const biscuit = await food("Oat biscuit", "treat", ["oats", "wheat"], 30, 1, "piece");
const mystery = await food("Market stall sausage", "treat", undefined, 60, 1, "piece");
const oil = await food("Omega drops", "supplement", [], undefined, 1, "scoop");
const plain = await food("Butcher's mix", "raw", undefined, undefined, 300);

// ---- Nori: more than a year of rich history, in a food trial ----
const nori = await m(api.dogs.create, { name: "Nori", breed: "Spaniel mix", sex: "female", neutered: true, birthDate: "2020-05-12", vetName: "Dr. Example", vetPhone: "+1 555 0100", kcalGoalPerDay: 900 });
const paws = await m(api.behaviours.create, { dogId: nori, name: "Paw licking" });
const scratching = await m(api.behaviours.create, { dogId: nori, name: "Scratching" });
const DAYS = Number(process.env.SEED_DAYS ?? 420);
const TRIAL = 70;

const itchMed = await m(api.medications.create, { dogId: nori, name: "Itch relief", dosage: "1 tablet", ...(basic ? {} : { startedOn: day(230) }) });
const antibiotic = await m(api.medications.create, { dogId: nori, name: "Antibiotic A", dosage: "250 mg" });
const probiotic = await m(api.medications.create, { dogId: nori, name: "Probiotic", dosage: "1 sachet" });

for (let ago = DAYS; ago >= 0; ago--) {
  // Meals: a food per phase, with gradual transitions
  const phase = ago > 300 ? chickenKibble : ago > 180 ? salmonKibble : ago > TRIAL ? turkeyWet : roo;
  const before = ago > 300 ? null : ago > 180 ? chickenKibble : ago > TRIAL ? salmonKibble : turkeyWet;
  const since = ago > 300 ? 99 : ago > 180 ? 300 - ago : ago > TRIAL ? 180 - ago : TRIAL - ago;
  const qty = (f) => (f.unit === "g" && f.kcalPer < 150 ? 390 : 108);
  for (const hour of [7, 18]) {
    const items = since < 8 && before && phase !== roo ? [item(before, Math.round(qty(before) / 2)), item(phase, Math.round(qty(phase) / 2))] : [item(phase, qty(phase))];
    if (hour === 18 && chance(0.5)) items.push(item(oil, 1));
    log(nori, "meal", at(ago, hour), { mealKind: "meal", items, appetite: chance(0.08) ? "most" : "all" });
  }
  let chicken = phase === chickenKibble || (before === chickenKibble && since < 8);
  const treats = 1 + Math.floor(random() * 3);
  for (let i = 0; i < treats; i++) {
    const chew = ago > TRIAL ? (chance(0.18) ? chickenChew : biscuit) : [66, 41, 40, 12].includes(ago) && i === 0 ? chickenChew : rooTreat;
    chicken ||= chew === chickenChew;
    log(nori, "meal", at(ago, 11 + i * 3, 20), { mealKind: "treat", items: [item(chew, 1)] });
  }
  if ([55, 20, 3].includes(ago)) log(nori, "meal", at(ago, 16, 40), { mealKind: "treat", items: [item(mystery, 1)] });
  if (ago % 23 === 5) log(nori, "meal", at(ago, 13), { mealKind: "treat", items: [{ name: "Carrot", qty: 30, unit: "g", kcal: 12 }] });

  // Walks and digestion
  const walks = 3 + (chance(0.5) ? 1 : 0);
  for (let i = 0; i < walks; i++) {
    const poop = i < 2;
    const loose = chance(chicken ? 0.22 : 0.07);
    log(nori, "walk", at(ago, [6, 12, 16, 20][i], 15), {
      durationMin: 15 + Math.floor(random() * (i === 2 ? 70 : 25)),
      pee: true,
      poop,
      ...(poop ? { stoolScore: loose ? 5 + (chance(0.25) ? 1 : 0) : 2 + (chance(0.4) ? 1 : 0), ...(ago === 9 && i === 0 ? { stoolFlags: ["blood"] } : {}) } : {}),
    });
  }
  for (let i = 0; i < 4; i++) log(nori, "pee", at(ago, [9, 14, 19, 22][i], 45));

  // Behaviours follow chicken in the last two weeks, with streaks of their own
  if (chance(0.92) && at(ago, 21) !== null) {
    const recentChicken = ago > 300 || (ago > 180 && ago < 188) ? 0.9 : ago > TRIAL ? 0.45 : ago > TRIAL - 21 ? 0.5 : 0.1;
    const severity = clamp(Math.round(recentChicken * 2 + random() * 1.4 - 0.4), 0, 3);
    later(api.behaviours.log, { behaviourId: paws, severity, at: at(ago, 21) });
    later(api.behaviours.log, { behaviourId: scratching, severity: clamp(Math.round(random() * 1.8 - 0.3), 0, 3), at: at(ago, 21, 5) });
  }

  if (ago % 7 === 1) {
    const kg = ago > TRIAL ? 21.8 + Math.sin(ago / 30) * 0.3 : 20.4 + (ago / TRIAL) * 1.4;
    log(nori, "weight", at(ago, 8), { weightKg: Math.round((kg + random() * 0.15) * 10) / 10 });
  }
  // Counted twice a week for the last months, with a full check every other week; older versions don't know them
  if (!basic && ago < 150 && ago % 4 === 2) {
    log(nori, "vitals", at(ago, 22), {
      vitals: {
        breathing: 17 + Math.floor(random() * 5),
        ...(ago % 8 === 2 ? { pulse: 78 + Math.floor(random() * 16) } : {}),
        ...(ago % 12 === 2 ? { gums: "pink", refill: "fast", skin: "fast", energy: chance(0.15) ? "low" : "normal", thirst: ago === 2 ? "more" : "normal", body: ago > TRIAL ? 7 : 6 } : {}),
      },
    });
  }
  if (ago <= 230 && ago >= 120) log(nori, "medication", at(ago, 8, 30), { medicationId: itchMed, amount: "1 tablet" });
  if (ago <= 205 && ago > 195) log(nori, "medication", at(ago, 8, 35), { medicationId: antibiotic, amount: "250 mg" });
  if (ago <= 45) log(nori, "medication", at(ago, 8, 40), { medicationId: probiotic, amount: "1 sachet" });
  if ([232, 122, 75].includes(ago)) log(nori, "vet", at(ago, 10), { notes: "Check-up. Skin and ears looked at; follow up in a few weeks." });
  if ([206, 90, 9].includes(ago)) log(nori, "symptom", at(ago, 19), { notes: "Red ear, shaking head in the evening." });
}
await flush();
await m(api.medications.setActive, { medicationId: itchMed, active: false });
await m(api.medications.update, { medicationId: antibiotic, name: "Antibiotic A", dosage: "250 mg", notes: "", end: { endsOn: day(196), endsAt: at(196, 23) } });

// Commands at different stages, practised in short sessions. Older versions can't date a try.
if (!basic) {
  const commands = [["Sit", 0.9, 0.97, 3], ["Come when called", 0.35, 0.75, 2], ["Leave it", 0.4, 0.35, 5]];
  for (const [name, early, late, every] of commands) {
    const commandId = await m(api.training.create, { dogId: nori, name });
    for (let ago = 80; ago >= 0; ago--) {
      if (ago % every) continue;
      const p = early + (late - early) * (1 - ago / 80);
      for (let i = 0; i < 3 + (ago % 3); i++) {
        const when = at(ago, 16, 30 + i * 2);
        if (when !== null) later(api.training.log, { commandId, result: chance(p) ? 2 : chance(0.6) ? 1 : 0, at: when });
      }
    }
  }
  await flush();
}

// ---- Pixel: a few weeks, full of gaps, no calories ----
const pixel = await m(api.dogs.create, { name: "Pixel", breed: "Terrier", sex: "male", birthDate: "2023-02-01" });
for (const ago of [40, 39, 36, 30, 29, 22, 15, 14, 9, 4, 2, 1]) {
  log(pixel, "walk", at(ago, 8), { durationMin: 25, pee: true, poop: chance(0.6), stoolScore: 3 });
  if (chance(0.6)) log(pixel, "meal", at(ago, 18), { mealKind: "meal", items: [item(plain, 300)] });
  if (ago % 2) log(pixel, "meal", at(ago, 12), { mealKind: "treat", amount: "a piece of cheese" });
}
for (const [ago, kg] of [[40, 8.1], [15, 8.3], [2, 8.2]]) log(pixel, "weight", at(ago, 9), { weightKg: kg });

// ---- Bean: brand new ----
await m(api.dogs.create, { name: "Bean" });
await flush();

if (!basic) {
  await m(api.households.setTimezone, { timezone: "Europe/Berlin" });
  await m(api.dogs.setGoals, { dogId: nori, direction: "lose", weightMinKg: 18.5, weightMaxKg: 20, kcalPerDay: 900, treatLimitPct: 10 });
  await m(api.trials.create, { dogId: nori, mode: "only", ingredients: ["kangaroo", "potato"], start: day(TRIAL), weeks: 8, note: "Planned with the vet." });
  for (let ago = 45; ago >= 1; ago--) if (ago % 6 !== 0) await m(api.dayMarks.set, { dogId: nori, day: day(ago), on: true });
}

console.log(`Seeded dogs Nori, Pixel and Bean. Sign in as ${username} / ${password}`);
