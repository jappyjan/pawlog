/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as analysis from "../analysis.js";
import type * as asking from "../asking.js";
import type * as auth from "../auth.js";
import type * as behaviours from "../behaviours.js";
import type * as crons from "../crons.js";
import type * as dayMarks from "../dayMarks.js";
import type * as documents from "../documents.js";
import type * as dogs from "../dogs.js";
import type * as events from "../events.js";
import type * as foodChanges from "../foodChanges.js";
import type * as foods from "../foods.js";
import type * as households from "../households.js";
import type * as ingredients from "../ingredients.js";
import type * as lib from "../lib.js";
import type * as limits from "../limits.js";
import type * as meals from "../meals.js";
import type * as medications from "../medications.js";
import type * as notify from "../notify.js";
import type * as push from "../push.js";
import type * as questions from "../questions.js";
import type * as reminders from "../reminders.js";
import type * as routines from "../routines.js";
import type * as schedule from "../schedule.js";
import type * as training from "../training.js";
import type * as trials from "../trials.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  analysis: typeof analysis;
  asking: typeof asking;
  auth: typeof auth;
  behaviours: typeof behaviours;
  crons: typeof crons;
  dayMarks: typeof dayMarks;
  documents: typeof documents;
  dogs: typeof dogs;
  events: typeof events;
  foodChanges: typeof foodChanges;
  foods: typeof foods;
  households: typeof households;
  ingredients: typeof ingredients;
  lib: typeof lib;
  limits: typeof limits;
  meals: typeof meals;
  medications: typeof medications;
  notify: typeof notify;
  push: typeof push;
  questions: typeof questions;
  reminders: typeof reminders;
  routines: typeof routines;
  schedule: typeof schedule;
  training: typeof training;
  trials: typeof trials;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
};
