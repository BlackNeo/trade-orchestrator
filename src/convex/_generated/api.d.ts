/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as auth_bruteforce from "../auth/bruteforce.js";
import type * as auth_emailOtp from "../auth/emailOtp.js";
import type * as auth_god from "../auth/god.js";
import type * as auth_installLock from "../auth/installLock.js";
import type * as auth_permissions from "../auth/permissions.js";
import type * as auth_pin from "../auth/pin.js";
import type * as auth_sessions from "../auth/sessions.js";
import type * as crons from "../crons.js";
import type * as demo_accounts from "../demo/accounts.js";
import type * as demo_engine from "../demo/engine.js";
import type * as exchange_account from "../exchange/account.js";
import type * as exchange_binance from "../exchange/binance.js";
import type * as exchange_data from "../exchange/data.js";
import type * as exchange_market from "../exchange/market.js";
import type * as exchange_normalize from "../exchange/normalize.js";
import type * as exchange_okx from "../exchange/okx.js";
import type * as exchange_okxDiagnose from "../exchange/okxDiagnose.js";
import type * as exchange_provider from "../exchange/provider.js";
import type * as exchange_strategyActions from "../exchange/strategyActions.js";
import type * as exchange_sync from "../exchange/sync.js";
import type * as exchange_syncMutations from "../exchange/syncMutations.js";
import type * as exchange_ws from "../exchange/ws.js";
import type * as http from "../http.js";
import type * as scheduler from "../scheduler.js";
import type * as seed from "../seed.js";
import type * as strategy_allocation from "../strategy/allocation.js";
import type * as strategy_analytics from "../strategy/analytics.js";
import type * as strategy_backtest from "../strategy/backtest.js";
import type * as strategy_constants from "../strategy/constants.js";
import type * as strategy_copilot from "../strategy/copilot.js";
import type * as strategy_events from "../strategy/events.js";
import type * as strategy_executor from "../strategy/executor.js";
import type * as strategy_exit from "../strategy/exit.js";
import type * as strategy_ircActions from "../strategy/ircActions.js";
import type * as strategy_ircScheduler from "../strategy/ircScheduler.js";
import type * as strategy_liveConfirmation from "../strategy/liveConfirmation.js";
import type * as strategy_liveConfirmationOps from "../strategy/liveConfirmationOps.js";
import type * as strategy_maintenance from "../strategy/maintenance.js";
import type * as strategy_manage from "../strategy/manage.js";
import type * as strategy_mlLearner from "../strategy/mlLearner.js";
import type * as strategy_params from "../strategy/params.js";
import type * as strategy_regime from "../strategy/regime.js";
import type * as strategy_risk from "../strategy/risk.js";
import type * as strategy_scoring from "../strategy/scoring.js";
import type * as strategy_selector from "../strategy/selector.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  "auth/bruteforce": typeof auth_bruteforce;
  "auth/emailOtp": typeof auth_emailOtp;
  "auth/god": typeof auth_god;
  "auth/installLock": typeof auth_installLock;
  "auth/permissions": typeof auth_permissions;
  "auth/pin": typeof auth_pin;
  "auth/sessions": typeof auth_sessions;
  crons: typeof crons;
  "demo/accounts": typeof demo_accounts;
  "demo/engine": typeof demo_engine;
  "exchange/account": typeof exchange_account;
  "exchange/binance": typeof exchange_binance;
  "exchange/data": typeof exchange_data;
  "exchange/market": typeof exchange_market;
  "exchange/normalize": typeof exchange_normalize;
  "exchange/okx": typeof exchange_okx;
  "exchange/okxDiagnose": typeof exchange_okxDiagnose;
  "exchange/provider": typeof exchange_provider;
  "exchange/strategyActions": typeof exchange_strategyActions;
  "exchange/sync": typeof exchange_sync;
  "exchange/syncMutations": typeof exchange_syncMutations;
  "exchange/ws": typeof exchange_ws;
  http: typeof http;
  scheduler: typeof scheduler;
  seed: typeof seed;
  "strategy/allocation": typeof strategy_allocation;
  "strategy/analytics": typeof strategy_analytics;
  "strategy/backtest": typeof strategy_backtest;
  "strategy/constants": typeof strategy_constants;
  "strategy/copilot": typeof strategy_copilot;
  "strategy/events": typeof strategy_events;
  "strategy/executor": typeof strategy_executor;
  "strategy/exit": typeof strategy_exit;
  "strategy/ircActions": typeof strategy_ircActions;
  "strategy/ircScheduler": typeof strategy_ircScheduler;
  "strategy/liveConfirmation": typeof strategy_liveConfirmation;
  "strategy/liveConfirmationOps": typeof strategy_liveConfirmationOps;
  "strategy/maintenance": typeof strategy_maintenance;
  "strategy/manage": typeof strategy_manage;
  "strategy/mlLearner": typeof strategy_mlLearner;
  "strategy/params": typeof strategy_params;
  "strategy/regime": typeof strategy_regime;
  "strategy/risk": typeof strategy_risk;
  "strategy/scoring": typeof strategy_scoring;
  "strategy/selector": typeof strategy_selector;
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

export declare const components: {};
