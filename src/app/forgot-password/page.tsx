import { googleOAuthConfig } from "@/lib/google-oauth";
import { recoveryMail } from "@/lib/recovery-mail";
import { RecoveryOptions } from "./recovery-options";

export const dynamic = "force-dynamic";
export default function ForgotPassword() {
  return <RecoveryOptions emailEnabled={Boolean(recoveryMail())} googleEnabled={Boolean(googleOAuthConfig())} />;
}
