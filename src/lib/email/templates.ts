/**
 * Email templates — clean, brand-consistent, accessible.
 * Plain HTML + inline styles for maximum client compatibility.
 */

const BRAND_NAME = "SaaSKit";
const BRAND_COLOR = "#3635f5";

interface ShellOptions {
  preview?: string;
  heading: string;
  body: string;
  cta?: { label: string; url: string };
  footer?: string;
}

function shell({ preview, heading, body, cta, footer }: ShellOptions): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${heading}</title>
${preview ? `<meta name="description" content="${preview}">` : ""}
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
${preview ? `<div style="display:none;font-size:1px;color:#fff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${preview}</div>` : ""}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f5f7;padding:32px 16px;">
  <tr><td align="center">
    <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
      <tr><td style="padding:32px 40px 24px;border-bottom:1px solid #e2e8f0;">
        <span style="display:inline-block;font-weight:700;font-size:18px;letter-spacing:-0.02em;color:${BRAND_COLOR};">${BRAND_NAME}</span>
      </td></tr>
      <tr><td style="padding:32px 40px 8px;">
        <h1 style="margin:0 0 16px;font-size:22px;font-weight:600;letter-spacing:-0.02em;color:#0f172a;line-height:1.3;">${heading}</h1>
        <div style="font-size:15px;line-height:1.6;color:#334155;">${body}</div>
      </td></tr>
      ${
        cta
          ? `
      <tr><td style="padding:24px 40px 32px;">
        <a href="${cta.url}" style="display:inline-block;background:${BRAND_COLOR};color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">${cta.label}</a>
        <p style="margin:24px 0 0;font-size:13px;color:#64748b;">If the button doesn't work, copy this link into your browser:<br/><a href="${cta.url}" style="color:${BRAND_COLOR};word-break:break-all;">${cta.url}</a></p>
      </td></tr>
      `
          : ""
      }
      <tr><td style="padding:24px 40px;border-top:1px solid #e2e8f0;background:#f8fafc;">
        <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.5;">
          ${footer ?? "If you didn't expect this email, you can safely ignore it."}<br/>
          Sent by ${BRAND_NAME}.
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`.trim();
}

export function verifyEmailTemplate({ url, name }: { url: string; name?: string | null }): {
  subject: string;
  html: string;
} {
  const greeting = name ? `Hi ${name},` : "Hi there,";
  return {
    subject: `Verify your email — ${BRAND_NAME}`,
    html: shell({
      preview: "Confirm your email to finish setting up your SaaSKit account.",
      heading: "Verify your email address",
      body: `<p>${greeting}</p><p>Welcome to ${BRAND_NAME}. Click the button below to verify this email address and finish setting up your account. This link expires in 24 hours.</p>`,
      cta: { label: "Verify email", url },
    }),
  };
}

export function resetPasswordTemplate({ url, name }: { url: string; name?: string | null }): {
  subject: string;
  html: string;
} {
  const greeting = name ? `Hi ${name},` : "Hi,";
  return {
    subject: `Reset your password — ${BRAND_NAME}`,
    html: shell({
      preview: "Reset your SaaSKit password using this link.",
      heading: "Reset your password",
      body: `<p>${greeting}</p><p>We received a request to reset your password. Click the button below to choose a new one. This link expires in 1 hour.</p><p>If you didn't request this, ignore this email — your password stays the same.</p>`,
      cta: { label: "Reset password", url },
      footer: "For your security, this link expires in 1 hour.",
    }),
  };
}

export function inviteTemplate({
  url,
  workspaceName,
  inviterName,
}: {
  url: string;
  workspaceName: string;
  inviterName: string;
}): { subject: string; html: string } {
  return {
    subject: `${inviterName} invited you to ${workspaceName} on ${BRAND_NAME}`,
    html: shell({
      preview: `Join ${workspaceName} on ${BRAND_NAME}.`,
      heading: `Join ${workspaceName}`,
      body: `<p><strong>${inviterName}</strong> has invited you to collaborate in <strong>${workspaceName}</strong> on ${BRAND_NAME}.</p><p>Click the button below to accept and create your account. This invitation expires in 7 days.</p>`,
      cta: { label: "Accept invitation", url },
    }),
  };
}
