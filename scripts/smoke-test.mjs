// End-to-end smoke test against a running Convex deployment:
//   node scripts/smoke-test.mjs [convexUrl]
import { execFileSync } from "node:child_process";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const url = process.argv[2] ?? process.env.VITE_CONVEX_URL ?? "http://127.0.0.1:3210";
const api = anyApi;
const rnd = Math.random().toString(36).slice(2, 7);
const assert = (c, msg) => { if (!c) throw new Error("FAIL: " + msg); console.log("✓", msg); };

/** Access tokens live about a minute, less than the test takes on a busy machine. */
function keepSignedIn(c, refreshToken) {
  let since = Date.now();
  const mutation = c.mutation.bind(c);
  for (const kind of ["query", "mutation", "action"]) {
    const call = c[kind].bind(c);
    c[kind] = async (...args) => {
      if (Date.now() - since > 20_000) {
        since = Date.now();
        c.clearAuth();
        const { tokens } = await mutation(api.auth.refreshSession, { refreshToken });
        refreshToken = tokens.refreshToken;
        c.setAuth(tokens.accessToken);
      }
      return call(...args);
    };
  }
}

async function user(name) {
  const c = new ConvexHttpClient(url);
  const r = await c.mutation(api.auth.signUpWithUsernamePassword, { username: `${name}-${rnd}`, password: "correct horse battery staple" });
  assert(r.status === "complete", `${name} signed up`);
  c.setAuth(r.tokens.accessToken);
  keepSignedIn(c, r.tokens.refreshToken);
  await c.mutation(api.users.setName, { name });
  return c;
}

const a = await user("Jan");
const b = await user("Wife");

await a.mutation(api.households.create, { name: "Test pack" });
const curA = await a.query(api.households.current, {});
assert(curA.household.inviteCode.length === 8, "household created with invite code");

await b.mutation(api.households.join, { code: curA.household.inviteCode.toLowerCase() });
const curB = await b.query(api.households.current, {});
assert(curB.household._id === curA.household._id && curB.members.length === 2, "partner joined via code");

const dogId = await a.mutation(api.dogs.create, { name: "Bello", breed: "Beagle", birthDate: "2021-04-01" });
const dogsB = (await b.query(api.households.current, {})).dogs;
assert(dogsB.some((d) => d._id === dogId), "partner sees the dog");

await b.mutation(api.dogs.update, { dogId, name: "Bello", measurements: { neck: 38.5, chest: 62 } });
const measured = async () => (await a.query(api.dogs.get, { dogId })).measurements;
assert((await measured()).neck === 38.5 && (await measured()).chest === 62, "partner's clothing measurements are shared");
await a.mutation(api.dogs.update, { dogId, name: "Bello" });
assert((await measured()).neck === 38.5, "updates without measurements keep them");
await a.mutation(api.dogs.update, { dogId, name: "Bello", measurements: { chest: 63 } });
assert((await measured()).neck === undefined && (await measured()).chest === 63, "a cleared measurement is removed");

await b.mutation(api.dogs.startWalk, { dogId });
await a.mutation(api.dogs.finishWalk, { dogId, pee: true, poop: true, notes: "" });
await a.mutation(api.events.log, { dogId, type: "weight", weightKg: 12.4 });
await b.mutation(api.events.log, { dogId, type: "meal", amount: "120 g" });
const last = await a.query(api.events.lastTimes, { dogId });
assert(last.pee && last.poop && last.walk && last.meal && last.weightKg === 12.4, "lastTimes includes walk pee/poop, meal, weight");

const checkId = await b.mutation(api.events.log, { dogId, type: "vitals", vitals: { breathing: 18.4, pulse: 84, gums: "pink", body: 5 } });
const checked = async () => (await a.query(api.events.range, { dogId, from: Date.now() - 3600e3 })).find((e) => e._id === checkId).vitals;
assert((await checked()).breathing === 18 && (await checked()).gums === "pink", "partner sees the health check");
await a.mutation(api.events.update, { eventId: checkId, at: Date.now(), vitals: { breathing: 20 } });
assert((await checked()).breathing === 20 && (await checked()).gums === undefined, "a cleared sign of a health check is removed");
const refused = (vitals) => a.mutation(api.events.log, { dogId, type: "vitals", vitals }).then(() => false, () => true);
assert((await refused(undefined)) && (await refused({})) && (await refused({ pulse: 900 })) && (await refused({ body: 12 })), "empty and impossible health checks are refused");

const tzName = "Europe/Berlin";
const medId = await a.mutation(api.medications.create, {
  dogId, name: "Apoquel", dosage: "1 tablet",
  schedule: { times: ["08:00"], repeat: "daily", firstDueAts: [Date.now() - 1000], timezone: tzName },
});
let meds = await b.query(api.medications.list, { dogId });
assert(meds[0].reminders.length === 1, "medication created with reminder");
const due0 = meds[0].reminders[0].dueAt;
await b.mutation(api.medications.giveDose, { medicationId: medId });
meds = await a.query(api.medications.list, { dogId });
assert(meds[0].lastDoseAt && meds[0].reminders[0].dueAt > due0 + 23 * 3600e3, "giving dose logs it and rolls reminder to tomorrow");

const remId = await a.mutation(api.reminders.create, { dogId, title: "Flea treatment", dueAt: Date.now() + 3600e3, timezone: tzName, repeat: "monthly" });
await b.mutation(api.reminders.complete, { reminderId: remId });
const rems = await a.query(api.reminders.list, {});
const flea = rems.find((r) => r._id === remId);
assert(flea && flea.dueAt > Date.now() + 27 * 86400e3, "completing monthly reminder rolls forward a month");

// Food library, meals with calories, stool details
const kibble = await a.mutation(api.foods.create, { name: "Lamb & Rice", kind: "dry", unit: "g", kcalPer: 360, defaultQty: 120 });
const foodsB = await b.query(api.foods.list, {});
assert(foodsB.some((f) => f._id === kibble), "partner sees the shared food list");
await b.mutation(api.events.log, {
  dogId, type: "meal", mealKind: "meal", appetite: "most",
  items: [{ foodId: kibble, name: "Lamb & Rice", qty: 120, unit: "g", kcal: 432 }, { name: "Pumpkin", qty: 20, unit: "g", kcal: 5.4 }, { name: "  " }],
});
const lm = await a.query(api.events.lastMeal, { dogId });
assert(lm && lm.items.length === 2 && lm.kcal === 437, "meal kcal is summed from items, blank items dropped");
await a.mutation(api.events.log, { dogId, type: "meal", mealKind: "treat", items: [{ name: "Chew", kcal: 80 }] });
assert((await a.query(api.events.lastMeal, { dogId })).kcal === 437, "treats don't replace the 'last meal'");
await a.mutation(api.events.log, { dogId, type: "poop", stoolScore: 9.4, stoolColor: "brown", stoolFlags: ["mucus"] });
await b.mutation(api.dogs.startWalk, { dogId });
await b.mutation(api.dogs.finishWalk, { dogId, pee: false, poop: true, stoolScore: 2 });
const todayEv = await a.query(api.events.range, { dogId, from: Date.now() - 3600e3 });
assert(todayEv.find((e) => e.type === "poop")?.stoolScore === 7, "stool score is clamped to 1–7");
assert(todayEv.find((e) => e.type === "walk" && e.stoolScore === 2), "walk stores stool score");
const breakfast = await a.mutation(api.meals.create, { dogId, name: "Breakfast", items: [{ foodId: kibble, name: "Lamb & Rice", qty: 120, unit: "g", kcal: 432 }, { name: "" }] });
const savedMeals = await b.query(api.meals.list, { dogId });
assert(savedMeals.length === 1 && savedMeals[0]._id === breakfast && savedMeals[0].kcal === 432 && savedMeals[0].items.length === 1, "saved meal shared, blank items dropped, kcal summed");
await a.mutation(api.users.setLocale, { locale: "de" });
assert((await a.query(api.users.me, {})).locale === "de", "user locale stored for localized push");
// Multi-file documents
const up = async (c, text) => {
  const res = await fetch(await c.mutation(api.documents.generateUploadUrl, {}), { method: "POST", headers: { "Content-Type": "text/plain" }, body: text });
  return (await res.json()).storageId;
};
const docId = await a.mutation(api.documents.create, {
  dogId, title: "Insurance", category: "insurance",
  files: [{ storageId: await up(a, "page 1"), name: "a.txt", contentType: "text/plain" }, { storageId: await up(a, "page 2"), name: "b.txt", contentType: "text/plain" }],
});
const s3 = await up(b, "page 3");
await b.mutation(api.documents.addFiles, { documentId: docId, files: [{ storageId: s3, name: "c.txt" }] });
let doc = (await a.query(api.documents.list, { dogId })).find((d) => d._id === docId);
assert(doc.files.length === 3 && doc.files.every((f) => f.url), "document holds several files with URLs");
await a.mutation(api.documents.reorderFiles, { documentId: docId, order: [s3, doc.files[0].storageId, doc.files[1].storageId] });
await a.mutation(api.documents.removeFile, { documentId: docId, storageId: doc.files[1].storageId });
doc = (await b.query(api.documents.list, { dogId })).find((d) => d._id === docId);
assert(doc.files.map((f) => f.name).join() === "c.txt,a.txt", "files reorder and remove");
const licking = await a.mutation(api.behaviours.create, { dogId, name: "  Licking paws ", notes: "" });
await b.mutation(api.behaviours.log, { behaviourId: licking, severity: 2, at: Date.now() - 86_400_000, notes: "after walk" });
const future = await a.mutation(api.behaviours.log, { behaviourId: licking, severity: 0, at: Date.now() + 7 * 86_400_000 });
let beh = await b.query(api.behaviours.list, { dogId });
assert(beh.behaviours[0].name === "Licking paws" && beh.logs.length === 2, "partner sees tracked behaviour and its entries");
assert(beh.logs.find((l) => l._id === future).at <= Date.now() + 6 * 60_000, "behaviour entries can't be dated in the future");
await a.mutation(api.behaviours.removeLog, { logId: future });
await a.mutation(api.behaviours.remove, { behaviourId: licking });
beh = await a.query(api.behaviours.list, { dogId });
assert(beh.behaviours.length === 0 && beh.logs.length === 0, "deleting a behaviour removes its entries");

let foodBlocked = false;
const outsider = await user("Stranger");
try { await outsider.mutation(api.foods.update, { foodId: kibble, name: "x", kind: "dry", unit: "g" }); } catch { foodBlocked = true; }
assert(foodBlocked, "non-members cannot edit the food list");
let behBlocked = false;
try { await outsider.query(api.behaviours.list, { dogId }); } catch { behBlocked = true; }
assert(behBlocked, "non-members cannot read tracked behaviours");
let blocked = false;
try { await outsider.query(api.events.lastTimes, { dogId }); } catch { blocked = true; }
assert(blocked, "non-members cannot read the dog's data");

/* ---------- Long-term analysis: goals, marks, tags, trials, markers, months ---------- */

const today = new Date().toISOString().slice(0, 10);
const dayBack = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const thisMonth = today.slice(0, 7);
/** Refused, and for the reason given: a call that fails for another one proves nothing. */
const rejects = async (promise, reason) => {
  try {
    await promise;
    return false;
  } catch (e) {
    if (!reason || e.data === reason) return true;
    console.error(`refused with "${e.data ?? e.message}" instead of "${reason}"`);
    return false;
  }
};
const dogNow = async () => await a.query(api.dogs.get, { dogId });

await a.mutation(api.households.setTimezone, { timezone: "Europe/Berlin", auto: true });
await b.mutation(api.households.setTimezone, { timezone: "America/New_York", auto: true });
assert((await a.query(api.households.current, {})).household.timezone === "Europe/Berlin", "the first device sets the household timezone once");
await b.mutation(api.households.setTimezone, { timezone: "Europe/London" });
assert((await a.query(api.households.current, {})).household.timezone === "Europe/London", "the timezone can be changed");
assert(await rejects(a.mutation(api.households.setTimezone, { timezone: "Nowhere/City" })), "unknown timezones are refused");

await a.mutation(api.dogs.setGoals, { dogId, direction: "lose", weightMinKg: 11, weightMaxKg: 12, kcalPerDay: 700, treatLimitPct: 8 });
await b.mutation(api.dogs.setGoals, { dogId, weightMaxKg: 11.8 });
let g = await dogNow();
assert(g.goalDirection === "lose" && g.goalWeightMinKg === 11 && g.goalWeightMaxKg === 11.8 && g.kcalGoalPerDay === 700, "both members set goals");
await a.mutation(api.dogs.update, { dogId, name: "Bello", breed: "Beagle" });
g = await dogNow();
assert(g.goalDirection === "lose" && g.treatLimitPct === 8 && g.kcalGoalPerDay === 700, "saving the profile keeps the goals");
await b.mutation(api.dogs.setGoals, { dogId, direction: null, weightMinKg: null, weightMaxKg: null, kcalPerDay: null, treatLimitPct: null });
g = await dogNow();
assert(g.goalDirection === undefined && g.goalWeightMinKg === undefined && g.kcalGoalPerDay === undefined && g.treatLimitPct === undefined, "each goal can be cleared");
assert(await rejects(a.mutation(api.dogs.setGoals, { dogId, weightMinKg: 20, weightMaxKg: 10 })), "min above max is refused");
assert(await rejects(a.mutation(api.dogs.setGoals, { dogId, treatLimitPct: 101 })), "treat limit is 0–100");

await a.mutation(api.dayMarks.set, { dogId, day: today, on: true });
await b.mutation(api.dayMarks.set, { dogId, day: today, on: true });
let marked = await b.query(api.dayMarks.list, { dogId, from: dayBack(30), to: today });
assert(marked.length === 1 && marked[0] === today, "a fully logged day is one shared mark");
await b.mutation(api.dayMarks.set, { dogId, day: today, on: false });
assert((await a.query(api.dayMarks.list, { dogId, from: dayBack(30), to: today })).length === 0, "marks can be undone");
await a.mutation(api.dayMarks.set, { dogId, day: today, on: true });
assert(await rejects(a.mutation(api.dayMarks.set, { dogId, day: "2999-01-01", on: true }), "That date is in the future"), "future days can't be marked");
assert(await rejects(a.mutation(api.dayMarks.set, { dogId, day: "0202-05-03", on: true }), "That date doesn't exist"), "mistyped years are refused");

const duck = await a.mutation(api.foods.create, { name: "Duck pot", kind: "wet", unit: "g", kcalPer: 100, ingredients: ["  Duck ", "duck", "Camel"] });
const foodNow = async (id) => (await a.query(api.foods.all, {})).find((f) => f._id === id);
assert((await foodNow(duck)).ingredients.join() === "duck,Camel", "ingredients are trimmed and deduplicated");
await b.mutation(api.foods.update, { foodId: duck, name: "Duck pot", kind: "wet", unit: "g", kcalPer: 100 });
assert((await foodNow(duck)).ingredients.length === 2, "an old client saving a food keeps its tags");
await b.mutation(api.foods.setIngredients, { foodId: duck, ingredients: [] });
assert((await foodNow(duck)).ingredients.length === 0, "a food can be 'none of these'");
await b.mutation(api.foods.setIngredients, { foodId: duck, ingredients: null });
assert((await foodNow(duck)).ingredients === undefined, "tags can be removed");
await b.mutation(api.foods.setIngredients, { foodId: duck, ingredients: ["camel"] });
assert((await foodNow(duck)).ingredients.join() === "camel", "custom ingredients keep one spelling per household");
await a.mutation(api.foods.remove, { foodId: duck });
assert(!(await a.query(api.foods.list, {})).some((f) => f._id === duck) && (await foodNow(duck)).deleted, "deleted foods are hidden but resolvable");

const trialArgs = { mode: "only", ingredients: ["kangaroo", "Potato"], start: dayBack(20), weeks: 8 };
const trialId = await a.mutation(api.trials.create, { dogId, ...trialArgs });
assert(await rejects(b.mutation(api.trials.create, { dogId, ...trialArgs }), "A trial is already running"), "one active trial per dog");
assert(await rejects(a.mutation(api.trials.update, { trialId, ...trialArgs, weeks: 27 }), "Plan between 1 and 26 weeks"), "trial length is bounded");
await b.mutation(api.trials.update, { trialId, ...trialArgs, note: "with the vet" });
await b.mutation(api.trials.addSlip, { trialId, day: dayBack(2), text: "found a bone" });
const mealId = await a.mutation(api.events.log, { dogId, type: "meal", mealKind: "meal", items: [{ name: "Beef bits", kcal: 100 }] });
await a.mutation(api.trials.ignoreSlip, { trialId, eventId: mealId, ignored: true });
await a.mutation(api.trials.addReintro, { trialId, ingredients: ["chicken"], start: dayBack(1), weeks: 2 });
await b.mutation(api.trials.allow, { trialId, ingredients: ["Quail", "kangaroo"] });
assert(await rejects(a.mutation(api.trials.update, { trialId, ...trialArgs, start: today }), "A slip or reintroduction is before that start"), "a trial can't start after its slips");
const otherOwnDog = await a.mutation(api.dogs.create, { name: "Second" });
const otherMeal = await a.mutation(api.events.log, { dogId: otherOwnDog, type: "meal", items: [{ name: "x" }] });
assert(await rejects(a.mutation(api.trials.ignoreSlip, { trialId, eventId: otherMeal, ignored: true }), "Not allowed"), "another dog's meal is no slip here");
let trial = (await b.query(api.trials.list, { dogId }))[0];
assert(trial.note === "with the vet" && trial.ingredients.join() === "kangaroo,potato,quail", "partner edits the running trial");
assert(trial.manualSlips.length === 1 && trial.ignoredSlips.length === 1 && trial.reintros.length === 1, "slips and reintroductions are stored");
await a.mutation(api.trials.removeSlip, { trialId, id: trial.manualSlips[0].id });
await a.mutation(api.trials.removeReintro, { trialId, id: trial.reintros[0].id });
await a.mutation(api.trials.end, { trialId, status: "finished", endedOn: today, conclusion: "unclear" });
trial = (await a.query(api.trials.list, { dogId }))[0];
assert(trial.status === "finished" && trial.manualSlips.length === 0 && trial.reintros.length === 0, "a trial can be finished");
await b.mutation(api.trials.reopen, { trialId });
trial = (await a.query(api.trials.list, { dogId }))[0];
assert(trial.status === "active" && trial.endedOn === undefined && trial.conclusion === "unclear", "a reopened trial runs again and keeps its conclusion");
await a.mutation(api.trials.end, { trialId, status: "finished", endedOn: today, conclusion: "unclear" });
const secondTrial = await a.mutation(api.trials.create, { dogId: otherOwnDog, ...trialArgs, ingredients: ["Camel milk"] });
const goat = await b.mutation(api.foods.create, { name: "Goat pot", kind: "wet", unit: "g", ingredients: ["camel MILK"] });
assert((await foodNow(goat)).ingredients.join() === "Camel milk", "a name first used in any dog's trial keeps its spelling");
await b.mutation(api.trials.remove, { trialId: secondTrial });
assert((await a.query(api.trials.list, { dogId: otherOwnDog })).length === 0, "a trial can be deleted");
await a.mutation(api.dogs.remove, { dogId: otherOwnDog });

const markerId = await a.mutation(api.foodChanges.add, { dogId, day: dayBack(3), foodId: kibble, note: "new bag" });
await b.mutation(api.foodChanges.update, { changeId: markerId, day: dayBack(4), foodName: "Something new" });
await a.mutation(api.foodChanges.dismiss, { dogId, day: dayBack(10), key: kibble });
let changes = await b.query(api.foodChanges.list, { dogId });
assert(changes.length === 2 && changes.find((c) => c._id === markerId).foodName === "Something new", "markers and dismissals are shared");
await b.mutation(api.foodChanges.remove, { changeId: changes.find((c) => c._id !== markerId)._id });
changes = await a.query(api.foodChanges.list, { dogId });
assert(changes.length === 1 && changes[0]._id === markerId, "a dismissal can be taken back");

// Changing what was eaten to food without calories drops the old total.
const swapped = await a.mutation(api.events.log, { dogId, type: "meal", items: [{ name: "Counted", kcal: 80 }] });
await b.mutation(api.events.update, { eventId: swapped, at: Date.now(), mealKind: "meal", items: [{ name: "Uncounted" }] });
const swappedNow = (await a.query(api.events.range, { dogId, from: Date.now() - 60_000 })).find((e) => e._id === swapped);
assert(swappedNow.items[0].name === "Uncounted" && swappedNow.kcal === undefined, "a changed meal does not keep the old calories");
await a.mutation(api.events.remove, { eventId: swapped });

// A medication with a start date and a recorded pause.
await a.mutation(api.medications.update, { medicationId: medId, name: "Apoquel", end: null, startedOn: dayBack(9) });
await b.mutation(api.medications.setActive, { medicationId: medId, active: false });
await b.mutation(api.medications.setActive, { medicationId: medId, active: true });
let overview = await a.query(api.analysis.overview, { dogId });
assert(overview.medications[0].startedOn === dayBack(9) && overview.medications[0].pauses.length === 1 && overview.medications[0].pauses[0].to, "start date and pause are recorded");
await a.mutation(api.medications.update, { medicationId: medId, name: "Apoquel", end: null });
overview = await a.query(api.analysis.overview, { dogId });
assert(overview.medications[0].startedOn === dayBack(9), "an old client saving a medication keeps its start date");
assert(await rejects(a.mutation(api.medications.update, { medicationId: medId, name: "Apoquel", end: { endsOn: dayBack(20), endsAt: Date.now() - 20 * 86_400_000 } }), "The end is before the start"), "an end before the kept start is refused");
const paws = await a.mutation(api.behaviours.create, { dogId, name: "Licking" });
await b.mutation(api.behaviours.log, { behaviourId: paws, severity: 2 });

/* ---------- Training tries and behaviour entries, now or some time ago ---------- */

const sit = await a.mutation(api.training.create, { dogId, name: "Sit" });
const tryOf = async (id) => (await b.query(api.training.list, { dogId })).logs.find((l) => l._id === id);
const [hourAgo, inAWeek, badDate] = [Date.now() - 3_600_000, Date.now() + 7 * 86_400_000, "That date doesn't exist"];
const tryNow = await a.mutation(api.training.log, { commandId: sit, result: 2, notes: " by the lake " });
assert(Math.abs((await tryOf(tryNow)).at - Date.now()) < 60_000 && (await tryOf(tryNow)).notes === "by the lake", "a try without a time is logged now, as old clients do");
const tryPast = await b.mutation(api.training.log, { commandId: sit, result: 1, at: hourAgo });
assert((await tryOf(tryPast)).at === hourAgo, "a try can be logged for earlier");
const tryFuture = await a.mutation(api.training.log, { commandId: sit, result: 0, at: inAWeek });
assert(Math.abs((await tryOf(tryFuture)).at - Date.now()) < 6 * 60_000, "a try can't be dated in the future");
for (const at of [NaN, -Infinity, Infinity, Date.UTC(1970, 5, 1)]) assert(await rejects(a.mutation(api.training.log, { commandId: sit, result: 1, at }), badDate), `a try at ${at} is refused`);
assert(await rejects(a.mutation(api.training.log, { commandId: sit, result: 1, notes: "x".repeat(1001) }), "That text is too long"), "a very long note on a try is refused");
assert((await tryOf(tryPast)).byUserId !== (await tryOf(tryNow)).byUserId, "a try belongs to whoever logged it");
await a.mutation(api.training.removeLog, { logId: tryPast });
assert(!(await tryOf(tryPast)), "either of the two can delete a try");
const down = await a.mutation(api.training.create, { dogId, name: "Down" });
for (let i = 7; i > 0; i--) await a.mutation(api.training.log, { commandId: down, result: 2, at: hourAgo - i * 86_400_000 });
const recent = (await b.query(api.training.list, { dogId, since: hourAgo })).logs;
assert(recent.filter((l) => l.commandId === down).length === 5 && recent.filter((l) => l.commandId === sit).length === 2, "'since' gives newer tries and the last five of every command, each once");
const row = [];
for (const result of [0, 1, 2]) row.push(await a.mutation(api.training.log, { commandId: down, result, at: hourAgo }));
for (const since of [undefined, hourAgo]) {
  const same = (await b.query(api.training.list, { dogId, since })).logs.filter((l) => l.commandId === down && l.at === hourAgo);
  assert(same.map((l) => l._id).join() === row.join(), `tries at the same time keep their order (${since ? "since" : "all"})`);
}
assert(recent.every((l, i) => !i || recent[i - 1].at <= l.at), "they come oldest first");

const mild = await a.mutation(api.behaviours.log, { behaviourId: paws, severity: 1, at: hourAgo, notes: "evening" });
const before = (await a.query(api.behaviours.list, { dogId })).logs.find((l) => l._id === mild);
const change = { logId: mild, severity: 3, at: hourAgo - 60_000, notes: "  after the walk " };
await b.mutation(api.behaviours.updateLog, change);
const noted = async () => (await a.query(api.behaviours.list, { dogId })).logs.find((l) => l._id === mild);
let entry = await noted();
assert(entry.severity === 3 && entry.at === hourAgo - 60_000 && entry.notes === "after the walk", "the partner can correct a behaviour entry");
assert(["byUserId", "dogId", "householdId", "behaviourId"].every((k) => entry[k] === before[k]), "a corrected entry keeps its author, dog and behaviour");
await b.mutation(api.behaviours.updateLog, { ...change, at: inAWeek, notes: " " });
entry = await noted();
assert(Math.abs(entry.at - Date.now()) < 6 * 60_000 && entry.notes === undefined, "a corrected entry can't move to the future, and an empty note clears it");
for (const at of [NaN, -Infinity, Date.UTC(1970, 5, 1)]) assert(await rejects(a.mutation(api.behaviours.updateLog, { ...change, at }), badDate), `moving an entry to ${at} is refused`);
assert(await rejects(a.mutation(api.behaviours.updateLog, { ...change, notes: "x".repeat(1001) }), "That text is too long"), "a very long note is refused");
const barking = await a.mutation(api.behaviours.create, { dogId, name: "Barking" });
for (const days of [3, 2]) await a.mutation(api.behaviours.log, { behaviourId: barking, severity: days, at: hourAgo - days * 86_400_000 });
const latest = (await b.query(api.behaviours.list, { dogId, since: hourAgo })).logs.filter((l) => l.behaviourId === barking);
assert(latest.length === 1 && latest[0].severity === 2, "'since' still gives every behaviour's latest entry");
await a.mutation(api.behaviours.removeLog, { logId: mild });
assert(await rejects(a.mutation(api.behaviours.updateLog, change), "Entry not found"), "a deleted entry can't be corrected");
const pawsLog = (await a.query(api.behaviours.list, { dogId })).logs.find((l) => l.behaviourId === paws)._id;

/* ---------- The app asks about behaviours ---------- */

await a.mutation(api.households.setTimezone, { timezone: tzName });
const asked = await a.mutation(api.dogs.create, { name: "Asked" });
const question = (c = a) => c.query(api.questions.latest, { dogId: asked });
const schedule = (every, time) => a.mutation(api.questions.setSchedule, { dogId: asked, every, time });
await schedule(0, "19:30"); // nothing may be asked but by this test
assert((await b.query(api.dogs.get, { dogId: asked })).ask.every === 0, "both share when to ask about a dog");
for (const time of ["19:31", "24:00", "7:30", "", "19:30:00"]) assert(await rejects(schedule(1, time), "Pick a time"), `asking at "${time}" is refused`);
const invalid = (promise) => promise.then(() => false, (e) => String(e).includes("ArgumentValidationError"));
for (const every of [4, -1, 1.5]) assert(await invalid(schedule(every, "19:30")), `asking every ${every} days is refused`);
assert((await question()) === null, "no question without behaviours");
await b.mutation(api.notify.setQuestionNotifications, { enabled: false });
assert((await b.query(api.users.me, {})).notifyQuestions === false && (await a.query(api.users.me, {})).notifyQuestions === undefined, "the questions' notifications are turned off for oneself only");

const watched = [];
for (const name of ["One", "Two", "Three", "Four"]) watched.push(await a.mutation(api.behaviours.create, { dogId: asked, name }));
// What asks is internal, so only the owner of a deployment can run it: the CLI can on this machine.
if (["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  const run = (fn, args) => execFileSync("npx", ["convex", "run", fn, JSON.stringify(args)], { env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" }, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  const now = Date.now();
  const slot = (ts) => new Date(Math.floor(ts / 900_000) * 900_000).toLocaleTimeString("en-GB", { timeZone: tzName, hour: "2-digit", minute: "2-digit" });
  const ask = (at) => run("questions:ask", { dogId: asked, now: at });
  ask(now);
  assert((await question()) === null, "a dog that is not to be asked about is left alone");
  await schedule(2, slot(now));
  ask(now);
  // The CLI chooses its deployment by itself. This dog's question proves it is the one tested here,
  // so nothing that reaches other dogs (askAll) may run before.
  let q = await question();
  assert(q.behaviours.map((x) => x.name).join() === "One,Two,Three" && q.behaviours.every((x) => x.severity === null && !x.unsure), "a due question asks about three behaviours");
  run("questions:askAll", { now });
  ask(now);
  assert((await question())._id === q._id, "asking again the same day changes nothing");
  assert((await question(b))._id === q._id, "both get the same question");

  const second = await a.mutation(api.dogs.create, { name: "Second" });
  const itch = await a.mutation(api.behaviours.create, { dogId: second, name: "x".repeat(58) + "🐶🐶🐶" });
  const itchy = await a.mutation(api.behaviours.log, { behaviourId: itch, severity: 1, at: now });
  await a.mutation(api.questions.setSchedule, { dogId: second, every: 1, time: slot(now) });
  const ofSecond = () => a.query(api.questions.latest, { dogId: second });
  run("questions:ask", { dogId: second, now });
  assert((await ofSecond()) === null, "no question when everything was rated that day");
  await a.mutation(api.behaviours.removeLog, { logId: itchy });
  run("questions:askAll", { now });
  let found = null;
  for (let i = 0; i < 40 && !found; i++) found = (await ofSecond()) ?? (await new Promise((r) => setTimeout(r, 250, null)));
  assert(found?.behaviours[0]._id === itch, "the regular run asks about every dog that is due, long names with emoji included");
  await a.mutation(api.dogs.remove, { dogId: second });

  const phone = (name) => ({ endpoint: `https://push.invalid/${name}-${rnd}`, p256dh: "x", auth: "x" });
  await a.mutation(api.notify.subscribe, phone("a"));
  await b.mutation(api.notify.subscribe, phone("b"));
  const reached = (args) => JSON.parse(run("notify:subscriptionsFor", { householdId: curA.household._id, ...args })).map((s) => s.endpoint);
  assert(reached({ onlyQuestions: true }).join() === phone("a").endpoint, "questions reach those who never chose, not those who turned them off");
  assert(reached({}).length === 2, "other notifications still reach both");
  await a.mutation(api.notify.unsubscribe, { endpoint: phone("a").endpoint });
  await b.mutation(api.notify.unsubscribe, { endpoint: phone("b").endpoint });

  const answer = await b.mutation(api.behaviours.log, { behaviourId: watched[0], severity: 2, at: q.at });
  assert((await question()).behaviours[0].severity === 2, "a rating by one answers it for both");
  await b.mutation(api.behaviours.removeLog, { logId: answer });
  assert((await question()).behaviours[0].severity === null, "taking the rating back opens it again");
  await a.mutation(api.behaviours.log, { behaviourId: watched[0], severity: 1, at: q.at - 3 * 86_400_000 });
  assert((await question()).behaviours[0].severity === null, "a rating of another day is no answer");

  const unsure = { questionId: q._id, behaviourId: watched[1], unsure: true };
  await a.mutation(api.questions.setUnsure, unsure);
  await a.mutation(api.questions.setUnsure, unsure);
  assert((await question()).behaviours[1].unsure && !(await question(b)).behaviours[1].unsure, "'don't know' is only for oneself");
  assert((await a.query(api.behaviours.list, { dogId: asked })).logs.every((l) => l.behaviourId !== watched[1]), "and writes no rating");
  await b.mutation(api.questions.setUnsure, unsure);
  await a.mutation(api.questions.setUnsure, { ...unsure, behaviourId: watched[0] });
  await a.mutation(api.questions.setUnsure, { ...unsure, unsure: false });
  const mine = (await question()).behaviours;
  assert(!mine[1].unsure && mine[0].unsure && (await question(b)).behaviours[1].unsure, "'don't know' can be taken back, and only that one");
  assert(await rejects(a.mutation(api.questions.setUnsure, { ...unsure, behaviourId: watched[3] }), "Behaviour not found"), "a behaviour that was not asked about is refused");
  assert(await rejects(a.mutation(api.questions.setUnsure, { ...unsure, behaviourId: paws }), "Behaviour not found"), "and so is another dog's");
  assert(await rejects(outsider.mutation(api.questions.setUnsure, unsure), "Not allowed"), "outsider cannot answer a question");

  await a.mutation(api.behaviours.setArchived, { behaviourId: watched[1], archived: true });
  await a.mutation(api.behaviours.remove, { behaviourId: watched[2] });
  assert((await question()).behaviours.map((x) => x.name).join() === "One", "archived and deleted behaviours leave the question");
  await schedule(0, slot(now));
  assert((await question()) === null, "turning it off closes the open question");
  await schedule(2, slot(now));

  const later = (days) => now + days * 86_400_000;
  // A day is not always 24 hours long.
  const askOn = async (days) => (await schedule(2, slot(later(days))), ask(later(days)));
  await askOn(1);
  assert((await question())._id === q._id, "no question on the day after");
  await askOn(2);
  const next = await question();
  assert(next._id !== q._id && next.behaviours.map((x) => x.name).join() === "Four,One", "two days later the next one, starting with what was not asked");
  assert(await rejects(a.mutation(api.questions.setUnsure, unsure), "Entry not found"), "the question before is gone");
  await a.mutation(api.dogs.remove, { dogId: asked });
  assert(await rejects(a.mutation(api.questions.setUnsure, { questionId: next._id, behaviourId: watched[0], unsure: true }), "Entry not found"), "a deleted dog's question is gone");
} else console.log("- asking itself is only checked on a local deployment");

// Months of history, including entries older than a year.
const old = Date.now() - 400 * 86_400_000;
const oldMonth = new Date(old).toISOString().slice(0, 7);
const oldId = await a.mutation(api.events.log, { dogId, type: "vet", at: old, notes: "first check-up" });
const monthOf = async (m) => await b.query(api.analysis.month, { dogId, month: m });
assert((await monthOf(oldMonth)).events.some((e) => e.id === oldId && e.notes === "first check-up"), "old entries are in their month");
assert((await a.query(api.analysis.firstEntry, { dogId })) === old, "'all' starts at the first entry");
assert((await monthOf(thisMonth)).events.length >= 4, "the current month has today's entries");
assert((await monthOf(thisMonth)).behaviourLogs.some((l) => l.behaviourId === paws && l.severity === 2), "months hold the behaviour entries");
assert((await a.query(api.analysis.overview, { dogId })).behaviours.some((x) => x._id === paws), "the overview lists the behaviours");
const typo = await a.mutation(api.events.log, { dogId, type: "note", at: Date.UTC(1970, 5, 1), notes: "mistyped year" });
assert((await a.query(api.analysis.firstEntry, { dogId })) === old, "an entry with a mistyped year is not the beginning");
await a.mutation(api.events.remove, { eventId: typo });
await a.mutation(api.events.update, { eventId: oldId, at: old + 40 * 86_400_000, notes: "moved" });
assert(!(await monthOf(oldMonth)).events.some((e) => e.id === oldId), "moving an entry moves it between months");
await a.mutation(api.events.remove, { eventId: oldId });
assert((await monthOf(new Date(old + 40 * 86_400_000).toISOString().slice(0, 7))).events.every((e) => e.id !== oldId), "deleting an entry removes it");

/* ---------- Another household can neither read nor change any of it ---------- */

await outsider.mutation(api.households.create, { name: "Other pack" });
const otherDog = await outsider.mutation(api.dogs.create, { name: "Rex" });
const reads = [
  ["analysis.month", api.analysis.month, { dogId, month: thisMonth }],
  ["analysis.month (empty)", api.analysis.month, { dogId, month: "2001-01" }],
  ["analysis.overview", api.analysis.overview, { dogId }],
  ["analysis.firstEntry", api.analysis.firstEntry, { dogId }],
  ["dayMarks.list", api.dayMarks.list, { dogId, from: dayBack(30), to: today }],
  ["dayMarks.list (empty)", api.dayMarks.list, { dogId, from: "2001-01-01", to: "2001-01-31" }],
  ["trials.list", api.trials.list, { dogId }],
  ["foodChanges.list", api.foodChanges.list, { dogId }],
  ["questions.latest", api.questions.latest, { dogId }],
];
for (const [name, fn, args] of reads) assert(await rejects(outsider.query(fn, args), "Not allowed"), `outsider cannot read ${name}`);
assert((await outsider.query(api.foods.all, {})).length === 0, "outsider sees none of the foods");
const writes = [
  ["dogs.setGoals", api.dogs.setGoals, { dogId, direction: "gain" }],
  ["dayMarks.set", api.dayMarks.set, { dogId, day: today, on: false }],
  ["foods.setIngredients", api.foods.setIngredients, { foodId: kibble, ingredients: ["beef"] }, "Food not found"],
  ["foods.remove", api.foods.remove, { foodId: kibble }, "Food not found"],
  ["trials.create", api.trials.create, { dogId, ...trialArgs }],
  ["trials.update", api.trials.update, { trialId, ...trialArgs }],
  ["trials.end", api.trials.end, { trialId, status: "stopped", endedOn: today }],
  ["trials.reopen", api.trials.reopen, { trialId }],
  ["trials.addReintro", api.trials.addReintro, { trialId, ingredients: ["beef"], start: today, weeks: 2 }],
  ["trials.allow", api.trials.allow, { trialId, ingredients: ["beef"] }],
  ["trials.removeReintro", api.trials.removeReintro, { trialId, id: "x" }],
  ["trials.removeSlip", api.trials.removeSlip, { trialId, id: "x" }],
  ["trials.addSlip", api.trials.addSlip, { trialId, day: today, text: "x" }],
  ["trials.ignoreSlip", api.trials.ignoreSlip, { trialId, eventId: mealId, ignored: true }],
  ["trials.remove", api.trials.remove, { trialId }],
  ["foodChanges.add", api.foodChanges.add, { dogId, day: today, foodName: "x" }],
  ["foodChanges.add with a foreign food", api.foodChanges.add, { dogId: otherDog, day: today, foodId: kibble }, "Food not found"],
  ["foodChanges.update", api.foodChanges.update, { changeId: markerId, day: today, foodName: "x" }],
  ["foodChanges.dismiss", api.foodChanges.dismiss, { dogId, day: today, key: "x" }],
  ["foodChanges.remove", api.foodChanges.remove, { changeId: markerId }],
  ["medications.update", api.medications.update, { medicationId: medId, name: "x", end: null, startedOn: today }],
  ["behaviours.updateLog", api.behaviours.updateLog, { logId: pawsLog, severity: 0, at: Date.now() }],
  ["questions.setSchedule", api.questions.setSchedule, { dogId, every: 0, time: "19:30" }],
  ["training.log", api.training.log, { commandId: sit, result: 2, at: hourAgo }],
];
for (const [name, fn, args, reason] of writes) assert(await rejects(outsider.mutation(fn, args), reason ?? "Not allowed"), `outsider cannot use ${name}`);

/* ---------- Deleting a dog removes its analysis data ---------- */

const temp = await a.mutation(api.dogs.create, { name: "Temp" });
await a.mutation(api.dayMarks.set, { dogId: temp, day: today, on: true });
const tempTrial = await a.mutation(api.trials.create, { dogId: temp, ...trialArgs });
const tempMarker = await a.mutation(api.foodChanges.add, { dogId: temp, day: today, foodName: "x" });
await a.mutation(api.dogs.remove, { dogId: temp });
assert(await rejects(a.mutation(api.trials.end, { trialId: tempTrial, status: "stopped", endedOn: today }), "Trial not found"), "a deleted dog's trial is gone");
assert(await rejects(a.mutation(api.foodChanges.remove, { changeId: tempMarker }), "Entry not found"), "a deleted dog's markers are gone");
assert(await rejects(a.query(api.dayMarks.list, { dogId: temp, from: today, to: today }), "Dog not found"), "a deleted dog's marks are gone");

const page = await b.query(api.events.list, { dogId, paginationOpts: { numItems: 20, cursor: null } });
assert(page.page.length >= 4, `history has ${page.page.length} events`);
console.log("\nAll good 🐶");
