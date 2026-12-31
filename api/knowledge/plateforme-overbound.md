---
title: "Overbound platform"
title_fr: "Billetterie d'Overbound"
link: https://www.overbound-race.com/
words: billets vendus billetterie plateforme stack technologies tickets sold platform
scene: monitor
---
Florian designed and developed Overbound's ticketing and participant management platform, as the only developer. It sold over 320 registrations and generated over €30,000 in 2026. Ticketing opened on 1 March 2026.

## Constraints and choices
Selling event tickets is a software problem with a deadline: registrations must be reliable, payments must reconcile and participants need clear information up to race day. As the only developer and main organiser, every technical choice had to stay cheap to run and easy to fix under pressure. Stripe handles payments, Supabase stores participants and registrations, and Sanity holds editable event content, so information could change without a redeploy.

## Stack
Next.js (App Router), React, TypeScript, Tailwind CSS, Supabase (Postgres, auth, row level security), Stripe, Resend, Amazon SES, Sanity, Zod, Zustand, TanStack Query, Vitest and Playwright tests, hosted on Vercel.
