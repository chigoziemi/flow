# Supabase auth email templates

Paste each file into Supabase → Authentication → Emails → Templates, with its subject.
Links go to /verify on flow.regwell.co.uk, which asks for a click before using the one-time token
(so email link scanners can't use it up), then signs the person in.

| Supabase template | File | Subject |
|---|---|---|
| Confirm signup | `confirm-signup.html` | Confirm your email for Regwell Flow |
| Reset password | `reset-password.html` | Reset your Regwell Flow password |
| Change email address | `change-email.html` | Confirm your new email for Regwell Flow |
| Invite user | `invite.html` | You've been invited to Regwell Flow |
