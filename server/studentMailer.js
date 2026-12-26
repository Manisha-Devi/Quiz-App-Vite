// Optional transactional email adapter. No secrets or tokens are logged.
export function createStudentMailer(env = process.env) {
  if (!env.STUDENT_MAIL_API_KEY || !env.STUDENT_MAIL_FROM || !env.STUDENT_APP_URL) return undefined;
  const base = new URL(env.STUDENT_APP_URL);
  if (base.protocol !== "https:") throw new Error("Student app URL must use HTTPS");
  return async ({email,purpose,token}) => {
    const url = new URL(purpose === "verify" ? "/verify-email" : "/reset-password", base);
    url.hash = new URLSearchParams({token}).toString();
    const response = await fetch("https://api.resend.com/emails", {
      method:"POST", headers:{"Authorization":"Bearer "+env.STUDENT_MAIL_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({from:env.STUDENT_MAIL_FROM,to:[email],subject:purpose==="verify"?"Verify your Vidya Neer account":"Reset your Vidya Neer password",text:"Open this link within 30 minutes: "+url.href}),
      signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("Student email delivery failed");
  };
}
