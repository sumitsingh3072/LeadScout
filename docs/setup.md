# Setup

What to do by hand, in order. Never paste a key into a chat or commit it.

## 1. Neon (database and sign-in)

1. console.neon.tech: create a project named `leadscout` in **AWS Asia Pacific (Singapore)**, with **Postgres database** and **Better Auth** (Neon Auth) turned on.
2. **Connect**: copy the connection string with **Pooled connection** on. This is `DATABASE_URL`.
3. **Auth**: copy the Auth URL (it ends in `/auth`). This is `NEON_AUTH_BASE_URL`.
4. In the Auth settings, turn on email verification by **verification code**, not link. People sign in with a code too, so there are no passwords.
5. Under trusted domains, add the site's address, for example `https://leadscout.sumitsingh.org`, with no slash at the end. Sign-in fails without it.

The deploy creates the tables, in a schema named `app`.

## 2. AWS (once per account)

In the AWS console pick the region **Singapore (ap-southeast-1)** and open **CloudShell**. Choose **Actions, Upload file** and upload `infra/bootstrap.yaml`. If a `bootstrap.yaml` from another project is already there, run `rm ~/bootstrap.yaml` first. Then paste:

```bash
grep -q 'Default: leadscout' ~/bootstrap.yaml && aws cloudformation deploy --stack-name leadscout-bootstrap --template-file ~/bootstrap.yaml --capabilities CAPABILITY_NAMED_IAM --parameter-overrides GitHubOwner=sumitsingh3072 GitHubRepo=LeadScout CreateGitHubProvider=false && aws cloudformation describe-stacks --stack-name leadscout-bootstrap --query "Stacks[0].Outputs[0].OutputValue" --output text
```

The last line printed is `AWS_ROLE_ARN`. If nothing is printed, the wrong file was uploaded. Only this repository's `main` branch can use the role, and no AWS keys are stored anywhere.

`CreateGitHubProvider=false` is for an account where another project has already connected GitHub. In a new account, leave it out.

## 3. GitHub (Settings, Secrets and variables, Actions)

| Secrets tab | Value |
|---|---|
| `DATABASE_URL`, `NEON_AUTH_BASE_URL` | from step 1 |
| `GEMINI_API_KEY` | from https://aistudio.google.com/apikey |
| `FERNET_KEY` | encrypts mailbox tokens. Make one with the command below. If it changes, everyone has to connect their mailbox again |
| `LINK_SECRET` | signs opt-out links. Make one with the same command. If it changes, links in emails already sent stop working |
| `TAVILY_KEY`, `GOOGLE_PLACES_KEY` | optional places to look for leads. Without them only OpenStreetMap is searched |
| `CONTACT_EMAIL` | recommended: OpenStreetMap asks apps to say who runs them |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | optional, for sending email. See step 5 |
| `SHEETS_SERVICE_ACCOUNT` | optional, for Google Sheets: the service account's JSON key on one line |

This PowerShell command copies a new random key to the clipboard. Run it once for each of the two:

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b).Replace('+','-').Replace('/','_') | Set-Clipboard
```

| Variables tab | Value |
|---|---|
| `AWS_ROLE_ARN` | from step 2 |
| `SITE_URL` | the site's address, for example `https://leadscout.sumitsingh.org` |
| `DAILY_AI_CAP`, `AWS_REGION`, `PROJECT_NAME` | optional |

Then **Actions, Backend, Run workflow**. The finished run's summary shows the API address.

## 4. Vercel

1. Import the repository with root directory `frontend`.
2. Add these, then deploy. After changing one, deploy again, as they are read when the site is built.

| Name | Value |
|---|---|
| `API_URL` | the API address from step 3 |
| `NEON_AUTH_BASE_URL` | from step 1 |
| `NEON_AUTH_COOKIE_SECRET` | a new random key, made with the command in step 3 |
| `VITE_CONTACT_EMAIL` | an address people can write to. It is public, on the privacy and terms pages |

3. **Settings, Domains**: add the site's address, and create the DNS record Vercel shows.

## 5. Sending email (optional)

- **Gmail:** in Google Cloud, turn on the Gmail API and create an OAuth client of type Web with the redirect address `<site>/api/v1/integrations/gmail/callback`. Until Google has reviewed the app, only the test users you list can connect.
- **Outlook:** in Microsoft Entra, register an app with the redirect address `<site>/api/v1/integrations/outlook/callback` and the `Mail.Send` permission.

Add the IDs and secrets in step 3 and run the workflow again.

## Moving to another AWS account

Turn scheduled scouts off and on again in the app after the move, as those schedules live in the AWS account. Repeat step 2 there, change `AWS_ROLE_ARN` in GitHub, run the workflow, and set the new API address in Vercel. The data stays in Neon. Then delete the `leadscout` stack in the old account.
