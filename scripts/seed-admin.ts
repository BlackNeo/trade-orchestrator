/* One-shot : provisionne le super admin sur le déploiement de dev.
   Usage : bun run scripts/seed-admin.ts */
import { ConvexClient } from "convex/browser";

const url =
  process.env.VITE_CONVEX_URL ?? "https://brave-trout-892.convex.cloud";

const client = new ConvexClient(url);

try {
  const removed = await client.mutation("seed:cleanupLegacy", {});
  console.log("[cleanupLegacy] ->", JSON.stringify(removed));

  const report = await client.action("seed:seedSuperAdmin", {});
  console.log("[seedSuperAdmin] ->", JSON.stringify(report));

  const status = await client.query("seed:adminStatus", {});
  console.log("[adminStatus] ->", JSON.stringify(status));

  // Test de bout en bout : sign-in réel (comme le ferait le formulaire).
  try {
    const ok = await client.action("auth:signIn", {
      provider: "pin",
      params: { username: "admin", pin: "24862684" },
    });
    console.log("[signIn admin] -> OK", JSON.stringify(ok).slice(0, 160));
  } catch (e) {
    console.log(
      "[signIn admin] FAILED:",
      e instanceof Error ? e.message : String(e),
    );
  }

  try {
    await client.action("auth:signIn", {
      provider: "pin",
      params: { username: "admin", pin: "00000000" },
    });
    console.log("[signIn wrongPin] -> UNEXPECTED SUCCESS");
  } catch (e) {
    console.log(
      "[signIn wrongPin] -> correctly rejected:",
      e instanceof Error ? e.message : String(e),
    );
  }
} finally {
  await client.close();
}
