// THIS FILE IS READ ONLY. Do not touch this file unless you are correctly adding a new auth provider in accordance to the vly auth documentation

import { convexAuth } from "@convex-dev/auth/server";
import { Anonymous } from "@convex-dev/auth/providers/Anonymous";
import { emailOtp } from "./auth/emailOtp";
import { pinAuth } from "./auth/pin";

// Connexion principale : username + PIN (provider `pin`).
// L'OTP e-mail et le mode invité restent disponibles en secondaire.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [pinAuth, emailOtp, Anonymous],
});