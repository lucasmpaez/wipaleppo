# WIP – Work in Progress · follow-up app

A web app for following up WIP beneficiaries in Aleppo. It works in Arabic and English.

* **Coordination:** sees all beneficiaries with the programme month (x of 24), how many months are left, the number of visits and the last visit, the status of this month's report, photos and videos, loan repayments and a programme summary. Everything exports to Excel.
* **Beneficiaries:** each one sees only their own business. They fill in the monthly report (the sales sheet plus the follow-up questions), upload photos and videos, and see their visits and repayments.

Logins use a username and password. The Supabase database rules make sure a beneficiary can never read another beneficiary's data.

```
docs/                        the app (index.html, app.js, i18n.js, style.css, config.js)
supabase/schema.sql          database, security rules and the photo/video storage
supabase/functions/admin-users/index.ts   lets coordinators create logins and reset passwords
tools/import_overview.py     turns the "WIP Overview" Excel into SQL that loads all beneficiaries
```

---

## Setup (one time, about 30 minutes)

### 1. Supabase project
1. Go to supabase.com and create a **new project**, for example `wip-aleppo`. Keep it separate from your other apps.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql` and click **Run**.
3. Go to **Authentication → Sign In / Providers → Email** and turn **off** "Confirm email". Leave Email sign-in **on**.

### 2. The login function
1. Open **Edge Functions → Deploy a new function → Via editor**.
2. Name it exactly `admin-users`.
3. Replace the example code with all of `supabase/functions/admin-users/index.ts` and click **Deploy**.

### 3. Your own coordinator account (the first one)
1. Go to **Authentication → Users → Add user → Create new user**.
   * Email: `nicola@wipaleppo.org` (username + `@wipaleppo.org`)
   * Password: one of your choice
   * Tick **Auto Confirm User**
2. In the **SQL Editor**, run this (change the username and name if needed):
   ```sql
   insert into public.profiles (id, username, full_name, role)
   select id, 'nicola', 'Nicola', 'coordinator' from auth.users where email = 'nicola@wipaleppo.org';
   ```

From now on you create every other coordinator in the app under **Coordination team**, and every beneficiary under **+ New beneficiary**.

### 4. Load the current beneficiaries (A2 and A3)
Run the `seed.sql` file (sent separately) **once** in the SQL Editor. It creates the beneficiaries from the overview sheet, with the amounts already repaid recorded as a single opening payment. Their challenges, suggestions and annual income go into the coordinator-only notes.
For a future edition, run `python3 tools/import_overview.py NewOverview.xlsx > seed-A4.sql` and run that file the same way.
⚠️ Don't put `seed.sql` in a public GitHub repo: it contains beneficiaries' personal data.

### 5. Connect the app
In Supabase go to **Project Settings → API** and copy the **Project URL** and the **anon public** key into `docs/config.js`.
(The anon key is meant to be public. Data is protected by the security rules, not by hiding this key.)

### 6. Put it online with GitHub
* **GitHub Pages**, like your other apps: push this folder to a repo, then go to **Settings → Pages → Deploy from a branch → main → /docs**.
  Pages on a *private* repo needs a paid GitHub plan. The code contains no beneficiary data, so a public repo is fine. Just never add `seed.sql` to it.
* Or **Netlify / Vercel** (free, works with private repos): import the repo and set the publish directory to `docs`.

Then open the link, log in, and give each beneficiary their username, password and the link.

---

## Day-to-day
* **New beneficiary:** *+ New beneficiary* → fill in the form → choose a username → the app shows the login details to hand over.
* **Visit:** open the beneficiary → *+ New visit* → notes, challenges, suggestions, photos and videos (the phone camera works).
* **Repayment:** open the beneficiary → *Loan & repayments* → record the payment.
* **Monthly report:** the beneficiary fills it in from their phone. Coordinators can also fill it in for them (open the month in the 24-month grid).
* **Donor report:** *Programme summary → Export to Excel*.

## Notes
* **Depreciation** is calculated monthly: purchase price ÷ (years × 12). The old sheet divided by years only, which counted a whole year of depreciation every month.
* Each new monthly report copies the machines, workers and fixed costs from the previous report, so beneficiaries only type what changed.
* **Storage:** the free Supabase plan holds 1 GB of files and up to 50 MB per file. The app shrinks photos automatically (about 200–400 KB each). Videos take the most space, so keep them short. If storage fills up, the Pro plan (25 USD/month) gives 100 GB.
* Free projects pause after about a week with no use. Reopen the project in Supabase and click *Restore*.
