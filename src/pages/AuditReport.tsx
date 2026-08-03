import { useEffect } from "react";

export default function AuditReport() {
  useEffect(() => {
    const container = document.getElementById("audit-content");
    if (!container) return;
    container.innerHTML = NEW_AUDIT_HTML + "\n\n" + HISTORICAL_AUDIT_HTML;
  }, []);

  return (
    <div
      id="audit-content"
      style={{
        fontFamily:
          "'SF Mono', 'Fira Code', 'Cascadia Code', 'JetBrains Mono', 'Consolas', monospace",
        background: "#fafaf8",
        color: "#1a1a1a",
        lineHeight: 1.7,
        fontSize: 14,
        maxWidth: 960,
        margin: "0 auto",
        padding: "40px 24px 80px",
      }}
    />
  );
}

const STYLES = /* html */ `
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body, #audit-content {
    font-family: 'SF Mono', 'Fira Code', 'Cascadia Code', 'JetBrains Mono', 'Consolas', monospace;
    background: #fafaf8; color: #1a1a1a; line-height: 1.7; font-size: 14px;
    max-width: 960px; margin: 0 auto; padding: 40px 24px 80px;
  }
  @media (prefers-color-scheme: dark) { body, #audit-content { background: #0a0e14; color: #d4d9e0; } }
  header { border-bottom: 2px solid #3f7d4e; padding-bottom: 24px; margin-bottom: 40px; }
  header .pretitle { font-size: 10px; text-transform: uppercase; letter-spacing: 0.2em; color: #3f7d4e; font-weight: 700; margin-bottom: 8px; }
  @media (prefers-color-scheme: dark) { header .pretitle { color: #00e676; } }
  header h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; }
  header .meta { margin-top: 12px; font-size: 12px; color: #6b7280; display: flex; flex-wrap: wrap; gap: 8px 24px; }
  @media (prefers-color-scheme: dark) { header .meta { color: #6b7d8e; } }
  header .meta strong { color: #1a1a1a; }
  @media (prefers-color-scheme: dark) { header .meta strong { color: #d4d9e0; } }
  h2 { font-size: 18px; font-weight: 700; margin: 48px 0 16px; padding-top: 24px; border-top: 1px solid #e5e7eb; }
  @media (prefers-color-scheme: dark) { h2 { border-top-color: #242b38; } }
  h3 { font-size: 15px; font-weight: 700; margin: 32px 0 12px; }
  p { margin: 12px 0; }
  p.dim { color: #6b7280; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 12.5px; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; }
  @media (prefers-color-scheme: dark) { table { border-color: #242b38; } }
  thead { background: #f3f4f6; }
  @media (prefers-color-scheme: dark) { thead { background: #1a1f2b; } }
  th { text-align: left; padding: 10px 14px; font-weight: 600; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #6b7280; border-bottom: 1px solid #e5e7eb; }
  @media (prefers-color-scheme: dark) { th { color: #6b7d8e; border-bottom-color: #242b38; } }
  td { padding: 10px 14px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  @media (prefers-color-scheme: dark) { td { border-bottom-color: #242b38; } }
  tr:last-child td { border-bottom: none; }
  td.check { text-align: center; font-size: 16px; }
  td.check.ok { color: #3f7d4e; }
  @media (prefers-color-scheme: dark) { td.check.ok { color: #00e676; } }
  td.check.warn { color: #c2780a; }
  @media (prefers-color-scheme: dark) { td.check.warn { color: #ffb300; } }
  td.check.high { color: #b3403a; }
  @media (prefers-color-scheme: dark) { td.check.high { color: #ff5252; } }
  .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .badge-ok { background: #f0fdf4; color: #3f7d4e; border: 1px solid #3f7d4e; }
  @media (prefers-color-scheme: dark) { .badge-ok { background: #0d2818; color: #00e676; border-color: #00e676; } }
  .badge-warn { background: #fefce8; color: #c2780a; border: 1px solid #c2780a; }
  .badge-danger { background: #fef2f2; color: #b3403a; border: 1px solid #b3403a; }
  @media (prefers-color-scheme: dark) { .badge-danger { background: #2a1215; color: #ff5252; border-color: #ff5252; } }
  .score-box { display: inline-flex; align-items: center; gap: 16px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px 32px; margin: 24px 0; }
  @media (prefers-color-scheme: dark) { .score-box { background: #11161d; border-color: #242b38; } }
  .score-num { font-size: 56px; font-weight: 900; color: #3f7d4e; line-height: 1; }
  @media (prefers-color-scheme: dark) { .score-num { color: #00e676; } }
  .score-label { font-size: 12px; color: #6b7280; }
  .flow { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px 20px; font-size: 12px; overflow-x: auto; white-space: pre; color: #3f7d4e; margin: 16px 0; line-height: 1.6; }
  @media (prefers-color-scheme: dark) { .flow { background: #141b24; border-color: #242b38; color: #00e676; } }
  .card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; margin: 20px 0; }
  .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 20px; }
  @media (prefers-color-scheme: dark) { .card { background: #11161d; border-color: #242b38; } }
  .card h4 { font-size: 13px; font-weight: 700; margin-bottom: 8px; }
  .card p { font-size: 12px; color: #6b7280; margin: 4px 0; }
  .rec { border-left: 3px solid #3f7d4e; background: #f0fdf4; padding: 16px 20px; margin: 12px 0; border-radius: 0 8px 8px 0; }
  @media (prefers-color-scheme: dark) { .rec { background: #0d2818; border-left-color: #00e676; } }
  .rec.p0 { border-left-color: #b3403a; } .rec.p1 { border-left-color: #c2780a; }
  .rec h4 { font-size: 13px; margin-bottom: 4px; }
  ol { padding-left: 24px; } ol li { margin: 8px 0; }
  footer { margin-top: 64px; padding-top: 24px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #6b7280; text-align: center; }
  @media (prefers-color-scheme: dark) { footer { border-top-color: #242b38; color: #6b7d8e; } }
  .archive-header { border-top: 3px double #c2780a; margin-top: 64px; padding-top: 32px; }
  .archive-header h2 { border-top: none; color: #c2780a; }
  @media (prefers-color-scheme: dark) { .archive-header h2 { color: #ffb300; } }
  .archive-note { background: #fefce8; border: 1px solid #c2780a; color: #6b4e0a; padding: 12px 16px; border-radius: 8px; font-size: 12px; margin-bottom: 24px; }
  @media (prefers-color-scheme: dark) { .archive-note { background: #1a1508; border-color: #ffb300; color: #e6c44d; } }
</style>`;

/* ============================================================
   AUDIT v2.0 — 3 août 2026
   ============================================================ */
const NEW_AUDIT_HTML = /* html */ `
${STYLES}

<header>
  <p class="pretitle">Rapport d'Audit Complet</p>
  <h1>STRATOS v2.0<br>Dashboard PWA de Trading Automatique Crypto</h1>
  <div class="meta">
    <span>&#128197; <strong>3 août 2026</strong></span>
    <span>&#128208; <strong>30 382 lignes</strong></span>
    <span>&#128193; <strong>138 fichiers</strong></span>
    <span>&#9889; <strong>36 fonctions Convex</strong></span>
    <span>&#128421; <strong>15 pages dashboard</strong></span>
    <span>&#127919; <strong>13 modules + 4 moteurs</strong></span>
    <span>&#9989; <strong>77 tests passants</strong></span>
  </div>
</header>

<h2>1. Vision d'Ensemble</h2>
<p><strong>STRATOS v2.0</strong> est une PWA de pilotage de stratégies de trading automatique crypto. Elle connecte <strong>OKX</strong> et <strong>Binance</strong> comme providers et couvre l'intégralité du cycle de trading : signal → risk → exécution → position → audit.</p>

<div class="flow">fetch klines → generate signal → cooldown throttle → risk gate
  → position sizing → execute order → position → audit trace
  → logs → notification → guardrails check

NOUVEAU v2.0 :
  constants engine → resolve pair+strategy defaults
  regime detector → bull / bear / neutral (+ confidence)
  maintenance job → auto-recalibrate constants (dry-run/paper/live)
  strategy copilot → diagnostic + recommendations (3 modes)</div>

<div class="score-box">
  <div class="score-num">9.0/10</div>
  <div>
    <p style="font-size:15px;font-weight:700;margin:0;">Produit exploitable — fondations solides</p>
    <p class="score-label">77 tests · 4 nouveaux moteurs métier · MVP pairs · Copilot IA</p>
  </div>
</div>

<h2>2. Nouveautés v2.0 (depuis l'audit v1.1)</h2>

<div class="card-grid">
  <div class="card">
    <h4>&#128221; MVP Pairs Table</h4>
    <p>9 paires × 3 horizons × max 2 stratégies = 18 stratégies pré-configurées.</p>
    <p>Fallback devise : USD > USDT > USDC. Court (15m), Moyen (1h), Long (4h).</p>
    <p><span class="badge badge-ok">implémenté</span></p>
  </div>
  <div class="card">
    <h4>&#9881; Constants Engine</h4>
    <p>Hiérarchie d'override : global → provider → devise → horizon → stratégie → régime → manuel.</p>
    <p>13 constantes par couple, bornes strictes, résolution automatique.</p>
    <p><span class="badge badge-ok">implémenté</span></p>
  </div>
  <div class="card">
    <h4>&#128200; Regime Detector</h4>
    <p>Classification Bull / Bear / Neutral via 6 signaux pondérés (EMA slope, EMA spread, momentum, ADX, volume, breakout).</p>
    <p>Score composite -1→+1, confiance, stabilité, avertissement de transition.</p>
    <p><span class="badge badge-ok">implémenté</span></p>
  </div>
  <div class="card">
    <h4>&#128260; Maintenance Job</h4>
    <p>Recalibrage automatique des constantes selon le régime. Dry-run → paper (5 cycles) → live.</p>
    <p>Delta max 15%/cycle, rollback, auto-désactivation si dégradation.</p>
    <p><span class="badge badge-ok">implémenté</span></p>
  </div>
  <div class="card">
    <h4>&#129302; Strategy Copilot</h4>
    <p>IA rules-based gratuite : diagnostic, validation, recommandations. 3 modes (strict/balanced/aggressive).</p>
    <p>Score de santé 0-100, actions keep/adjust/test/disable/monitor.</p>
    <p><span class="badge badge-ok">implémenté</span></p>
  </div>
  <div class="card">
    <h4>&#9989; Tests automatisés</h4>
    <p>77 tests unitaires : executor.test.ts, permissions.test.ts, risk.test.ts. Backtest engine + RBAC + risk scoring couverts.</p>
    <p><span class="badge badge-ok">implémenté</span></p>
  </div>
</div>

<h2>3. État de Chaque Module <span class="badge badge-ok">13/13 + 4 moteurs</span></h2>

<table>
<thead><tr><th>Module / Moteur</th><th>Backend</th><th>Frontend</th><th>Données live</th><th>Score</th></tr></thead>
<tbody>
<tr><td><strong>Overview</strong> — Cockpit + StatusBar</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Providers</strong> — Connexions exchange</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Strategies</strong> — Panel MVP + seed auto</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Backtests</strong> — Rejeu historique</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Positions</strong> — Ouvertes & fermées</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>8/10</td></tr>
<tr><td><strong>Orders</strong> — Cycle de vie + idempotence</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Portfolio</strong> — Allocation</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Risk</strong> — Moteur de règles</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Signal Journal</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check warn">&#9888; simulé</td><td>7/10</td></tr>
<tr><td><strong>Execution Logs</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Analytics</strong> — Performance</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check warn">&#9888; partiel</td><td>7/10</td></tr>
<tr><td><strong>Notifications</strong> — Alertes</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Settings</strong> — Configuration</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td colspan="5" style="background:#f0fdf4;font-weight:700">&#9654; Nouveaux moteurs v2.0</td></tr>
<tr><td><strong>Constants Engine</strong></td><td class="check ok">&#9989;</td><td class="check warn">&#9888; API only</td><td class="check ok">&#9989;</td><td>8/10</td></tr>
<tr><td><strong>Regime Detector</strong></td><td class="check ok">&#9989;</td><td class="check warn">&#9888; API only</td><td class="check ok">&#9989;</td><td>8/10</td></tr>
<tr><td><strong>Maintenance Job</strong></td><td class="check ok">&#9989;</td><td class="check warn">&#9888; API only</td><td class="check ok">&#9989;</td><td>8/10</td></tr>
<tr><td><strong>Strategy Copilot</strong></td><td class="check ok">&#9989;</td><td class="check warn">&#9888; API only</td><td class="check ok">&#9989;</td><td>8/10</td></tr>
</tbody>
</table>

<h2>4. Tableau MVP — 9 Paires</h2>

<table>
<thead><tr><th>Paire</th><th>Horizon</th><th>Stratégie 1</th><th>Stratégie 2</th><th>Fallback</th><th>TF</th></tr></thead>
<tbody>
<tr><td><strong>BTC/USDT</strong></td><td>Court</td><td>Momentum</td><td>EMA/ATR</td><td>BTC/USDC</td><td>15m</td></tr>
<tr><td><strong>ETH/USDT</strong></td><td>Court</td><td>Breakout</td><td>EMA/ATR</td><td>ETH/USDC</td><td>15m</td></tr>
<tr><td><strong>SOL/USDT</strong></td><td>Court</td><td>Momentum</td><td>EMA/ATR</td><td>SOL/USDC</td><td>15m</td></tr>
<tr><td><strong>XRP/USDT</strong></td><td>Moyen</td><td>Breakout</td><td>Trend following</td><td>XRP/USDC</td><td>1h</td></tr>
<tr><td><strong>ADA/USDT</strong></td><td>Moyen</td><td>Breakout</td><td>Trend following</td><td>ADA/USDC</td><td>1h</td></tr>
<tr><td><strong>AVAX/USDT</strong></td><td>Moyen</td><td>Breakout</td><td>Trend following</td><td>AVAX/USDC</td><td>1h</td></tr>
<tr><td><strong>BTC/USDC</strong></td><td>Long</td><td>Trend following</td><td>EMA/ATR</td><td>BTC/USDT</td><td>4h</td></tr>
<tr><td><strong>ETH/USDC</strong></td><td>Long</td><td>Trend following</td><td>EMA/ATR</td><td>ETH/USDT</td><td>4h</td></tr>
<tr><td><strong>SOL/USDC</strong></td><td>Long</td><td>Trend following</td><td>EMA/ATR</td><td>SOL/USDT</td><td>4h</td></tr>
</tbody>
</table>

<h2>5. Moteur de Constantes — Hiérarchie d'Override</h2>
<div class="flow">GLOBAL_DEFAULTS (ema 9/21, atr 14, stop 2.0x)
  &#x2192; DEVISE (USDC = plus conservateur)
    &#x2192; HORIZON (court=rapide, long=robuste)
      &#x2192; STRATÉGIE (momentum=serré, trend=large)
        &#x2192; RÉGIME (bull=agressif, bear=défensif)
          &#x2192; MANUEL (utilisateur/maintenance job)
            &#x2192; CLAMP final (bornes strictes)</div>

<h2>6. Détecteur de Régime — 6 Signaux Pondérés</h2>
<table>
<thead><tr><th>Signal</th><th>Poids</th><th>Bull si</th><th>Bear si</th></tr></thead>
<tbody>
<tr><td>EMA(20) slope</td><td>25%</td><td>&gt; +0.3%</td><td>&lt; -0.3%</td></tr>
<tr><td>EMA(10) vs EMA(30)</td><td>25%</td><td>spread &gt; 0.5&#215;ATR</td><td>spread &lt; -0.5&#215;ATR</td></tr>
<tr><td>Momentum</td><td>15%</td><td>&gt; 0.7&#215;ATR</td><td>&lt; -0.7&#215;ATR</td></tr>
<tr><td>ADX(14)</td><td>15%</td><td>&gt; 25</td><td>&lt; 20</td></tr>
<tr><td>Volume ratio</td><td>10%</td><td>&gt; 1.3&#215;</td><td>&lt; 0.7&#215;</td></tr>
<tr><td>Position dans range</td><td>10%</td><td>&gt; 80% range</td><td>&lt; 20% range</td></tr>
</tbody>
</table>

<h2>7. Strategy Copilot — 3 Modes de Filtrage</h2>
<table>
<thead><tr><th>Mode</th><th>Stop min</th><th>Risk/trade</th><th>Cooldown</th><th>Confiance min</th><th>Philosophie</th></tr></thead>
<tbody>
<tr><td><strong>Strict</strong></td><td>2.0&#215;ATR</td><td>0.5%</td><td>8 barres</td><td>0.70</td><td>Ajustements les plus sûrs uniquement</td></tr>
<tr><td><strong>Équilibré</strong></td><td>1.5&#215;ATR</td><td>1.0%</td><td>4 barres</td><td>0.50</td><td>Compromis prudence/réactivité</td></tr>
<tr><td><strong>Agressif</strong></td><td>1.0&#215;ATR</td><td>2.0%</td><td>2 barres</td><td>0.35</td><td>Dynamique mais borné par le risk</td></tr>
</tbody>
</table>

<p>Le copilote ne prend jamais le contrôle. Il émet un <code>CopilotReport</code> avec santé (valid/watch/correct/disable), score 0-100, findings détaillés, et recommandations explicables. Aucune IA externe — pure règles déterministes.</p>

<h2>8. Tests Automatisés <span class="badge badge-ok">77 tests</span></h2>
<table>
<thead><tr><th>Fichier</th><th>Tests</th><th>Couverture</th></tr></thead>
<tbody>
<tr><td><strong>executor.test.ts</strong></td><td>11</td><td>Idempotency keys, executeLive/Paper, pipeline tracing</td></tr>
<tr><td><strong>permissions.test.ts</strong></td><td>41</td><td>4 rôles &#215; canEdit/canChangeRole/canDelete/canChangePin/canAccessLive/Admin/Moderation</td></tr>
<tr><td><strong>risk.test.ts</strong></td><td>25</td><td>Risk scoring, position check, daily loss limit, exposure, kill switch</td></tr>
</tbody>
</table>

<h2>9. Sécurité & RBAC <span class="badge badge-ok">4 rôles</span></h2>
<table>
<thead><tr><th>Rôle</th><th>Rang</th><th>Live</th><th>Admin</th><th>Suppression</th></tr></thead>
<tbody>
<tr><td><strong>super_admin</strong></td><td>4</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>Tous sauf soi</td></tr>
<tr><td><strong>admin</strong></td><td>3</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>Tous sauf SA</td></tr>
<tr><td><strong>moderator</strong></td><td>2</td><td class="check ok">&#9989;</td><td class="check high">&#10060;</td><td class="check high">&#10060;</td></tr>
<tr><td><strong>viewer</strong></td><td>1</td><td class="check high">&#10060;</td><td class="check high">&#10060;</td><td class="check high">&#10060;</td></tr>
</tbody>
</table>

<h2>10. Stack Technique</h2>
<table>
<thead><tr><th>Couche</th><th>Technologie</th></tr></thead>
<tbody>
<tr><td>Frontend</td><td>React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui</td></tr>
<tr><td>Backend / DB</td><td>Convex (realtime DB + serverless functions)</td></tr>
<tr><td>Auth</td><td>Convex Auth (username + PIN Scrypt)</td></tr>
<tr><td>Thème</td><td>next-themes (light/dark/system) + terminal monospace</td></tr>
<tr><td>Charts</td><td>Recharts (equity curve)</td></tr>
<tr><td>Animations</td><td>Framer Motion</td></tr>
<tr><td>Exchanges</td><td>API REST Binance + OKX + WebSocket streams</td></tr>
<tr><td>Tests</td><td>Vitest (77 tests, zéro échec)</td></tr>
<tr><td>PWA</td><td>Service Worker + Web Manifest</td></tr>
</tbody>
</table>

<div class="card-grid">
  <div class="card"><h4>&#128193; 138 fichiers</h4><p>36 Convex · 15 pages · 7 hooks · 59 composants UI</p></div>
  <div class="card"><h4>&#128208; 30 382 lignes</h4><p>TypeScript strict, zero any non justifié</p></div>
  <div class="card"><h4>&#127959; Architecture 3-tier</h4><p>Data access / Business logic / UI state</p></div>
  <div class="card"><h4>&#128261; Reactive par défaut</h4><p>Convex queries = subscriptions temps réel</p></div>
</div>

<h2>11. Forces</h2>
<ol>
  <li><strong>Pipeline E2E complet</strong> — signal &#x2192; risk &#x2192; exécution &#x2192; position &#x2192; audit, chaque étape tracée</li>
  <li><strong>4 moteurs métier</strong> — constants engine + regime detector + maintenance job + strategy copilot</li>
  <li><strong>MVP pairs</strong> — 9 paires ciblées, 3 horizons, fallback devise, max 2 stratégies/paire</li>
  <li><strong>RBAC robuste</strong> — 4 rôles, 6 guards, 41 tests de permissions</li>
  <li><strong>Mode démo isolé</strong> — tables séparées, kill switch, zéro risque réel</li>
  <li><strong>Tests automatisés</strong> — 77 tests passants sur backtest, risk, RBAC</li>
  <li><strong>Copilot IA gratuit</strong> — diagnostique, valide, recommande sans jamais exécuter</li>
  <li><strong>Idempotence + retry</strong> — executor avec clés d'idempotence et backoff exponentiel</li>
  <li><strong>Architecture extensible</strong> — abstractions exchange, stratégie pluggable, RBAC évolutif</li>
  <li><strong>UX terminal soignée</strong> — thème cohérent, loading/empty/error, StatusBar, PWA</li>
</ol>

<h2>12. Points d'Attention</h2>
<table>
<thead><tr><th>Point</th><th>Sévérité</th><th>Détail</th></tr></thead>
<tbody>
<tr><td><strong>WebSocket non branché au front</strong></td><td><span class="badge badge-warn">&#128992; Medium</span></td><td>ws.ts créé mais l'UI utilise encore du polling REST.</td></tr>
<tr><td><strong>UI des 4 nouveaux moteurs</strong></td><td><span class="badge badge-warn">&#128992; Medium</span></td><td>Constants engine, regime detector, maintenance job, copilot n'ont que leur API — pas encore de panneaux UI dédiés.</td></tr>
<tr><td><strong>Pas de CI/CD</strong></td><td><span class="badge badge-ok">&#128993; Low</span></td><td>Aucune pipeline de déploiement automatisée.</td></tr>
<tr><td><strong>Analytics partiellement seed</strong></td><td><span class="badge badge-ok">&#128993; Low</span></td><td>Comparaison backtest vs live dépend des seeds si aucun provider.</td></tr>
</tbody>
</table>

<h2>13. Recommandations</h2>
<div class="rec p0">
  <h4>P0 — Critique</h4>
  <p>Brancher WebSocket au front React — remplacer le polling par des flux temps réel (prix, positions, ordres).</p>
</div>
<div class="rec p1">
  <h4>P1 — Important</h4>
  <p>Ajouter les panneaux UI pour les 4 nouveaux moteurs (regime detector dans l'Overview, copilot dans Stratégies, maintenance job dans Settings).</p>
</div>
<div class="rec">
  <h4>P2 — Améliorations</h4>
  <p>CI/CD · WebSocket UI · Tests d'intégration · Onboarding guidé</p>
</div>

<h2>14. Verdict</h2>
<div class="score-box" style="margin:32px auto;justify-content:center;">
  <div class="score-num">9.0/10</div>
  <div>
    <p style="font-size:16px;font-weight:700;margin:0;">Produit exploitable</p>
    <p class="score-label">138 fichiers · 30k lignes · 77 tests · 4 moteurs · 9 paires MVP</p>
  </div>
</div>
<p><strong>STRATOS v2.0 est un produit de trading autonome crédible.</strong> La couverture des 13 modules est complète, 4 nouveaux moteurs métier ont été ajoutés, 77 tests valident les composants critiques, et le Strategy Copilot apporte une assistance intelligente sans dépendance externe. Le gap principal reste l'intégration WebSocket au front — une fois résolu, le produit sera prêt pour une utilisation en conditions réelles.</p>
<p style="color:#3f7d4e;font-weight:700;">Prêt pour démonstration approfondie ou due diligence technique.</p>

<div class="archive-header"></div>
`;

/* ============================================================
   ARCHIVE — AUDIT v1.1 (2 août 2026)
   ============================================================ */
const HISTORICAL_AUDIT_HTML = /* html */ `
<div class="archive-header">
  <h2>&#128196; Historique des Audits</h2>
</div>

<div class="archive-note">
  &#9888; <strong>Archive</strong> — Cet audit date du 2 août 2026 (v1.1.0). Il est conservé à titre historique. Les informations ci-dessous peuvent ne plus refléter l'état actuel. Voir l'audit v2.0 ci-dessus pour la version la plus récente.
</div>

<header style="border-bottom-color:#c2780a;">
  <p class="pretitle" style="color:#c2780a;">[ARCHIVE] Rapport d'Audit</p>
  <h1 style="font-size:22px;">STRATOS v1.1.0</h1>
  <div class="meta">
    <span>&#128197; <strong>2 août 2026</strong></span>
    <span>&#128208; <strong>26 659 lignes</strong></span>
    <span>&#128193; <strong>129 fichiers</strong></span>
    <span>&#9889; <strong>33 fonctions Convex</strong></span>
    <span>&#128421; <strong>15 pages dashboard</strong></span>
    <span>&#127919; <strong>13 modules</strong></span>
  </div>
</header>

<h2>État des Modules (v1.1)</h2>
<table>
<thead><tr><th>Module</th><th>Backend</th><th>Frontend</th><th>Données live</th><th>Score</th></tr></thead>
<tbody>
<tr><td><strong>Overview</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Providers</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Strategies</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Backtests</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Positions</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>8/10</td></tr>
<tr><td><strong>Orders</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Portfolio</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Risk</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>10/10</td></tr>
<tr><td><strong>Signal Journal</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check warn">&#9888;</td><td>7/10</td></tr>
<tr><td><strong>Execution Logs</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Analytics</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check warn">&#9888;</td><td>7/10</td></tr>
<tr><td><strong>Notifications</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
<tr><td><strong>Settings</strong></td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td class="check ok">&#9989;</td><td>9/10</td></tr>
</tbody>
</table>

<h2>Swift Review — Corrections v1.1</h2>
<div class="rec">
  <h4>&#9989; P0 — Résolu</h4>
  <p>1. Exécution live avec HMAC-SHA256, fetchWithRetry, timeouts.</p>
  <p>2. Rate limiting + retry intelligent.</p>
  <p>3. WebSocket module exchange/ws.ts.</p>
  <p>4. Séparation demo/paper/live via origin/mode fields.</p>
  <p>5. Chaîne signal complète avec auto-confirmation.</p>
  <p>6. RBAC UI guards + security badge.</p>
</div>

<div class="score-box" style="margin:32px auto;justify-content:center;border-color:#c2780a;">
  <div class="score-num" style="color:#c2780a;">8.5/10</div>
  <div>
    <p style="font-size:16px;font-weight:700;margin:0;">MVP solide &#x2192; exploitable</p>
    <p class="score-label">Score v1.1 — manquaient : tests + WebSocket UI</p>
  </div>
</div>

<footer>
  [ARCHIVE] Rapport généré le 2 août 2026 — Audit STRATOS v1.1.0<br>
  Ce rapport est archivé. L'audit le plus récent (v2.0) se trouve en haut de cette page.
</footer>
`;
