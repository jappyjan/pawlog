// End-to-end smoke test against a running Convex deployment:
//   node scripts/smoke-test.mjs [convexUrl]
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const url = process.argv[2] ?? process.env.VITE_CONVEX_URL ?? "http://127.0.0.1:3210";
const api = anyApi;
const rnd = Math.random().toString(36).slice(2, 7);
const assert = (c, msg) => { if (!c) throw new Error("FAIL: " + msg); console.log("✓", msg); };

async function user(name) {
  const c = new ConvexHttpClient(url);
  const r = await c.mutation(api.auth.signUpWithUsernamePassword, { username: `${name}-${rnd}`, password: "correct horse battery staple" });
  assert(r.status === "complete", `${name} signed up`);
  c.setAuth(r.tokens.accessToken);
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

const page = await b.query(api.events.list, { dogId, paginationOpts: { numItems: 20, cursor: null } });
assert(page.page.length >= 4, `history has ${page.page.length} events`);
console.log("\nAll good 🐶");
