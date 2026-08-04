/* ============================================================
   STRATOS — V3.3-FINAL — IRC-Server Glue
   ============================================================ */

import { internalMutation, internalAction, mutation, query } from "../_generated/server";
import { v } from "convex/values";
import {
  IRC_DEFAULT_CAPITAL_POLICY,
  IRC_MIN_GAP_SEC,
  planIrcSession,
  shouldHaltIrcSession,
  ircRandomSessionDuration,
  ircRandomPair,
  decideIrcAutotune,
  type IrcCapitalPolicy,
  type IrcSessionPlan,
} from "./ircScheduler";
import {
  FULL_CONTROL_MIN_CONFIDENCE,
  learnFromSessions,
  suggestLearnedPatch,
  type SessionSample,
} from "./mlLearner";
import { TIER_LIMITS, type InvestorTier } from "./manage";
import type { MacroRegime } from "./regime";
import type { StrategyType, TradeHorizon } from "../../lib/trading-data";

function fixedRandom(seed: number): () => number {
  let s = seed | 0;
  return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 1_000_000) / 1_000_000; };
}

function buildPlan(rand: () => number, now: number, policy: IrcCapitalPolicy, overrides: any = {}): IrcSessionPlan {
  const duration = overrides.durationSec ?? ircRandomSessionDuration(rand());
  return planIrcSession({
    rand, durationSec: duration,
    pair: overrides.pair ?? ircRandomPair(rand),
    strategyType: overrides.strategy ?? "momentum",
    horizon: overrides.horizon ?? "court", regime: "neutral",
    initialParams: [], capitalPolicy: policy, origin: "demo", nowMs: now,
  });
}

const IRC_DEFAULT_SETTINGS = {
  ircEnabled: true,
  ircState: "auto" as "stop"|"auto"|"manual",
  ircProvider: "okx" as "binance"|"okx",
  ircMode: "fullcontrol" as "observe"|"fullcontrol",
  ircCapitalTier: "small" as "starter"|"small"|"standard"|"large",
  ircMinDurationSec: 30*60, ircMaxDurationSec: 4*60*60,
  ircNotifyOnStart: true, ircNotifyOnStop: true,
  ircNotifyOnHalt: true, ircNotifyOnAutoTune: true,
};

async function loadIrcSettings(ctx: any, userId: any) {
  const row = await ctx.db.query("userSettings").withIndex("by_user",(q:any)=>q.eq("userId",userId)).first();
  if(!row) return {...IRC_DEFAULT_SETTINGS};
  return {
    ircEnabled: row.ircEnabled ?? IRC_DEFAULT_SETTINGS.ircEnabled,
    ircState: row.ircState ?? IRC_DEFAULT_SETTINGS.ircState,
    ircProvider: row.ircProvider ?? IRC_DEFAULT_SETTINGS.ircProvider,
    ircMode: row.ircMode ?? IRC_DEFAULT_SETTINGS.ircMode,
    ircCapitalTier: row.ircCapitalTier ?? IRC_DEFAULT_SETTINGS.ircCapitalTier,
    ircMinDurationSec: row.ircMinDurationSec ?? IRC_DEFAULT_SETTINGS.ircMinDurationSec,
    ircMaxDurationSec: row.ircMaxDurationSec ?? IRC_DEFAULT_SETTINGS.ircMaxDurationSec,
    ircNotifyOnStart: row.ircNotifyOnStart ?? IRC_DEFAULT_SETTINGS.ircNotifyOnStart,
    ircNotifyOnStop: row.ircNotifyOnStop ?? IRC_DEFAULT_SETTINGS.ircNotifyOnStop,
    ircNotifyOnHalt: row.ircNotifyOnHalt ?? IRC_DEFAULT_SETTINGS.ircNotifyOnHalt,
    ircNotifyOnAutoTune: row.ircNotifyOnAutoTune ?? IRC_DEFAULT_SETTINGS.ircNotifyOnAutoTune,
  };
}

// --- runIrcTick (cron) ---
export const runIrcTick = internalMutation({
  args: { nowMs: v.number(), trigger: v.union(v.literal("cron"),v.literal("manual")), seed: v.optional(v.number()), mode: v.optional(v.union(v.literal("observe"),v.literal("fullcontrol"))), capitalPolicyTier: v.optional(v.union(v.literal("starter"),v.literal("small"),v.literal("standard"),v.literal("large"))) },
  handler: async (ctx,args) => {
    const now=args.nowMs, mode=args.mode??"fullcontrol", rand=fixedRandom(args.seed??now);
    const recentSessions=await ctx.db.query("ircSessions").collect();
    const openSessions=recentSessions.filter((s:any)=>s.closedAt===undefined);
    let sessionsClosed=0,sessionsHalted=0,autoTuneLogged=0;
    const learnedByUser=new Map<string,SessionSample[]>();

    for(const s of openSessions){
      if(s.endsAt>now)continue;
      const tradesDuring=await ctx.db.query("demoOrders").withIndex("by_user_time",(q:any)=>q.eq("userId",s.userId).gt("timestamp",s.startedAt).lt("timestamp",s.endsAt)).collect();
      const equityRows=await ctx.db.query("demoEquityCurve").withIndex("by_user",(q:any)=>q.eq("userId",s.userId)).collect();
      const inWindow=equityRows.filter((e:any)=>e.timestamp>=s.startedAt&&e.timestamp<=s.endsAt);
      const startEquity=inWindow.length?inWindow[0].equity:s.capitalUsd;
      const endEquity=inWindow.length?inWindow[inWindow.length-1].equity:s.capitalUsd;
      const pnlPct=startEquity>0?((endEquity-startEquity)/startEquity)*100:0;
      const winRate=tradesDuring.length?tradesDuring.filter((t:any)=>Number(t.avgFillPrice)>0).length/tradesDuring.length:0;
      const maxDdPct=inWindow.reduce((m:number,e:any)=>Math.min(m,((e.equity-s.capitalUsd)/s.capitalUsd)*100-(e.drawdown??0)),0);
      const halt=shouldHaltIrcSession({drawdownPct:maxDdPct,atrPct:0,dailyLossPct:pnlPct,weeklyLossPct:pnlPct,consecutiveStopOuts:0},s.capitalUsd);
      const haltedNow=halt.triggered;
      const outcomeFinal=haltedNow?"halted":pnlPct>1?"positive":pnlPct<-1?"negative":"flat";
      await ctx.db.patch(s._id,{closedAt:now,outcome:outcomeFinal,pnlPct,tradesCount:tradesDuring.length,winRate,profitFactor:winRate/Math.max(.01,1-winRate),expectancyPct:tradesDuring.length?pnlPct/tradesDuring.length:0,maxDrawdownPct:maxDdPct,haltReason:haltedNow?halt.reason:undefined});
      sessionsClosed+=1; if(haltedNow)sessionsHalted+=1;
      const sample:SessionSample={sessionId:s._id.toString(),strategyType:(s.strategy as StrategyType)??"momentum",pair:s.pair,horizon:(s.horizon as TradeHorizon)??"court",regime:(s.regime as MacroRegime)??"neutral",params:[],winRatePct:winRate*100,avgWinPct:pnlPct>0?pnlPct:0,avgLossPct:pnlPct<0?pnlPct:0,pnlPct,maxDrawdownPct:maxDdPct,durationSec:s.durationSec,origin:s.origin};
      const arr=learnedByUser.get(s.userId)??[]; arr.push(sample); learnedByUser.set(s.userId,arr);
      await ctx.db.insert("executionLogs",{userId:s.userId as any,level:haltedNow?"RISK":"INFO",source:"irc-scheduler",message:haltedNow?`IRC session interrompue — ${halt.reason} (pnl ${pnlPct.toFixed(2)} %)`:`IRC session clôturée — ${outcomeFinal} pnl ${pnlPct.toFixed(2)} % sur ${tradesDuring.length} trade(s)`,eventCategory:"system_event",origin:(s.origin==="testnet"?"paper":"demo")as any,sessionId:s._id.toString(),timestamp:now});
    }

    for(const[userId,samples]of learnedByUser){
      const distributions=learnFromSessions(samples); const target=samples[samples.length-1];
      const patch=suggestLearnedPatch(target.params,distributions,{strategyType:target.strategyType,horizon:target.horizon,regime:target.regime});
      const decision=decideIrcAutotune(patch,mode);
      await ctx.db.insert("ircAutoTuneLog",{userId:userId as any,clusterKey:`${target.strategyType}|${target.horizon}|${target.regime}`,mode,observations:patch?.observations??0,confidence:patch?.confidence??0,adjustments:(patch?.adjustments??[]).map(a=>({key:a.paramKey,oldValue:a.oldValue,newValue:a.newValue,rationale:a.rationale})),apply:decision.apply,reason:decision.reason,sessionIds:samples.map((_,i)=>`${userId}-${i}`),createdAt:now});
      autoTuneLogged+=1;
    }

    // Démarrer nouvelles sessions (respecte 3-state + provider)
    const startableUsers=await ctx.db.query("demoAccounts").withIndex("by_user_active",(q:any)=>q.eq("isActive",true)).collect();
    let startedNow=0;
    for(const user of startableUsers){
      const userSettings=await ctx.db.query("userSettings").withIndex("by_user",(q:any)=>q.eq("userId",user.userId)).first();
      const state=userSettings?.ircState??"auto";
      const ircEnabled=userSettings?.ircEnabled!==false;
      if(!ircEnabled||state==="stop")continue;
      const userTier=(userSettings?.ircCapitalTier as InvestorTier)??args.capitalPolicyTier??"small";
      const userPolicy:IrcCapitalPolicy={...IRC_DEFAULT_CAPITAL_POLICY,tier:userTier,capitalUsd:TIER_LIMITS[userTier].minInvestment,rationale:`IRC tick · tier ${userTier}`};
      const last=await ctx.db.query("ircSessions").withIndex("by_user_time",(q:any)=>q.eq("userId",user.userId)).order("desc").first();
      if(last&&now-(last.createdAt??0)<IRC_MIN_GAP_SEC*1000)continue;
      if(last&&!last.closedAt)continue;
      const plan=buildPlan(rand,now,userPolicy);
      const id=await ctx.db.insert("ircSessions",{userId:user.userId as any,origin:"demo",tier:plan.tier,capitalUsd:plan.capitalUsd,pair:plan.pair,strategy:plan.strategyType,horizon:plan.horizon,regime:plan.regime,durationSec:plan.durationSec,startedAt:plan.startAt,endsAt:plan.endAt,seed:Math.floor(rand()*1e9),createdAt:now});
      startedNow+=1;
      await ctx.db.insert("executionLogs",{userId:user.userId as any,level:"INFO",source:"irc-scheduler",message:`IRC session planifiée — ${plan.pair} · ${plan.strategyType} · ${(plan.durationSec/60).toFixed(0)} min`,eventCategory:"system_event",origin:"demo" as const,sessionId:id.toString(),timestamp:now});
    }
    return { mode, sessionsClosed, sessionsHalted, autoTuneLogged, startedNow, ts: now };
  },
});

export const startIrcSessionForUser=mutation({
  args:{durationSec:v.optional(v.number()),pair:v.optional(v.string()),strategy:v.optional(v.union(v.literal("momentum"),v.literal("trend-following"),v.literal("breakout"),v.literal("ema-atr"),v.literal("swift-custom"))),horizon:v.optional(v.union(v.literal("court"),v.literal("moyen"),v.literal("long"))),capitalPolicyTier:v.optional(v.union(v.literal("starter"),v.literal("small"),v.literal("standard"),v.literal("large")))},
  handler:async(ctx,args)=>{
    const identity=await ctx.auth.getUserIdentity(); if(!identity)throw new Error("Non authentifié");
    const userId=identity.subject as any; const tier=args.capitalPolicyTier??"small";
    const policy:IrcCapitalPolicy={...IRC_DEFAULT_CAPITAL_POLICY,tier,capitalUsd:TIER_LIMITS[tier].minInvestment,rationale:`IRC manuel · tier ${tier}`};
    const now=Date.now(); const plan=buildPlan(Math.random,now,policy,{durationSec:args.durationSec,pair:args.pair,strategy:args.strategy,horizon:args.horizon});
    const id=await ctx.db.insert("ircSessions",{userId,origin:"demo",tier:plan.tier,capitalUsd:plan.capitalUsd,pair:plan.pair,strategy:plan.strategyType,horizon:plan.horizon,regime:plan.regime,durationSec:plan.durationSec,startedAt:plan.startAt,endsAt:plan.endAt,seed:Math.floor(Math.random()*1e9),createdAt:now});
    return{ok:true,sessionId:id,plan};
  },
});

export const runIrcTickAction=internalAction({args:{seed:v.optional(v.number())},handler:async(ctx,args)=>{const api=await import("../_generated/api");await ctx.runMutation(api.internal.strategy.ircActions.runIrcTick,{nowMs:Date.now(),trigger:"cron" as const,seed:args.seed??Date.now(),mode:"fullcontrol" as const})}});

// --- PANNEAU ADMIN ---
export const getIrcSettings=query({args:{},handler:async(ctx)=>{const identity=await ctx.auth.getUserIdentity();if(!identity)return{authenticated:false as const,defaults:IRC_DEFAULT_SETTINGS};const settings=await loadIrcSettings(ctx,identity.subject);return{authenticated:true as const,userId:identity.subject,settings}}}); 

export const setIrcState=mutation({
  args:{state:v.union(v.literal("stop"),v.literal("auto"),v.literal("manual")),provider:v.optional(v.union(v.literal("binance"),v.literal("okx")))},
  handler:async(ctx,args)=>{
    const identity=await ctx.auth.getUserIdentity(); if(!identity)throw new Error("Non authentifié");
    const userId=identity.subject as any; const now=Date.now();
    const existing=await ctx.db.query("userSettings").withIndex("by_user",(q:any)=>q.eq("userId",userId)).first();
    const patch:any={ircState:args.state,ircEnabled:args.state!=="stop",updatedAt:now};
    if(args.provider)patch.ircProvider=args.provider;
    if(existing){await ctx.db.patch(existing._id,patch)}else{await ctx.db.insert("userSettings",{userId:userId as any,...patch})}
    await ctx.db.insert("notifications",{userId:userId as any,severity:"info",category:"system",title:`IRC → ${args.state}`,message:`Le scheduler IRC est en mode ${args.state}${args.provider?" · provider "+args.provider:""}.`,source:"irc-admin",read:false,timestamp:now});
    return{ok:true,state:args.state};
  },
});

export const updateIrcSettings=mutation({
  args:{mode:v.optional(v.union(v.literal("observe"),v.literal("fullcontrol"))),capitalTier:v.optional(v.union(v.literal("starter"),v.literal("small"),v.literal("standard"),v.literal("large"))),minDurationSec:v.optional(v.number()),maxDurationSec:v.optional(v.number()),notifyOnStart:v.optional(v.boolean()),notifyOnStop:v.optional(v.boolean()),notifyOnHalt:v.optional(v.boolean()),notifyOnAutoTune:v.optional(v.boolean()),provider:v.optional(v.union(v.literal("binance"),v.literal("okx")))},
  handler:async(ctx,args)=>{
    const identity=await ctx.auth.getUserIdentity(); if(!identity)throw new Error("Non authentifié");
    const userId=identity.subject as any; const now=Date.now();
    const patch:Record<string,number|string|boolean|undefined>={updatedAt:now};
    if(args.mode!==undefined)patch.ircMode=args.mode;
    if(args.capitalTier!==undefined)patch.ircCapitalTier=args.capitalTier;
    if(args.minDurationSec!==undefined)patch.ircMinDurationSec=args.minDurationSec;
    if(args.maxDurationSec!==undefined)patch.ircMaxDurationSec=args.maxDurationSec;
    if(args.notifyOnStart!==undefined)patch.ircNotifyOnStart=args.notifyOnStart;
    if(args.notifyOnStop!==undefined)patch.ircNotifyOnStop=args.notifyOnStop;
    if(args.notifyOnHalt!==undefined)patch.ircNotifyOnHalt=args.notifyOnHalt;
    if(args.notifyOnAutoTune!==undefined)patch.ircNotifyOnAutoTune=args.notifyOnAutoTune;
    if(args.provider!==undefined)patch.ircProvider=args.provider;
    const existing=await ctx.db.query("userSettings").withIndex("by_user",(q:any)=>q.eq("userId",userId)).first();
    if(existing){await ctx.db.patch(existing._id,patch as any)}else{await ctx.db.insert("userSettings",{userId:userId as any,...(patch as any)})}
    return{ok:true};
  },
});

export const getIrcLastSessions=query({args:{n:v.optional(v.number())},handler:async(ctx,args)=>{const identity=await ctx.auth.getUserIdentity();if(!identity)return[];return await ctx.db.query("ircSessions").withIndex("by_user_time",(q:any)=>q.eq("userId",identity.subject as any)).order("desc").take(args.n??10)}});
export const getIrcAutoTuneLog=query({args:{n:v.optional(v.number())},handler:async(ctx,args)=>{const identity=await ctx.auth.getUserIdentity();if(!identity)return[];return await ctx.db.query("ircAutoTuneLog").withIndex("by_user_time",(q:any)=>q.eq("userId",identity.subject as any)).order("desc").take(args.n??10)}});
export const markNotificationRead=mutation({args:{notificationId:v.string()},handler:async(ctx,args)=>{const identity=await ctx.auth.getUserIdentity();if(!identity)throw new Error("Non authentifié");const doc=await ctx.db.get(args.notificationId as any);if(!doc||(doc as any).userId!==identity.subject)return{ok:false};await ctx.db.patch(args.notificationId as any,{read:true});return{ok:true}}});
export const markAllNotificationsRead=mutation({args:{category:v.optional(v.string())},handler:async(ctx,args)=>{const identity=await ctx.auth.getUserIdentity();if(!identity)throw new Error("Non authentifié");const unread=await ctx.db.query("notifications").withIndex("by_user_read",(q:any)=>q.eq("userId",identity.subject).eq("read",false)).collect();let count=0;for(const n of unread){if(args.category&&n.category!==args.category)continue;await ctx.db.patch(n._id,{read:true});count+=1}return{ok:true,count}}});
