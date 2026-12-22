# Phase 33 — Restaurant Business Assistant

## Delivered
- Added an owner/manager-only assistant endpoint at `POST /api/manager/assistant`.
- Added a chat-style assistant panel to the manager analytics page with starter prompts.
- Supports business summary, top-selling items, stock/restock, peak-hour and recommendation questions.
- Answers are built from the existing tenant-scoped `get_business_intelligence` and `get_ai_restaurant_insights` RPCs.
- Request length is limited to 300 characters; reporting periods are restricted to 7, 30 or 90 days.
- Responses are private and non-cacheable. The endpoint does not accept a restaurant ID from the browser.

## Scope and limitations
This is a deterministic, rule-based natural-language intent router over recorded analytics, not a generative LLM or trained machine-learning model. It does not send restaurant data to an external AI provider, create purchase orders, alter inventory, change prices, or take operational actions. Questions outside supported intents receive the general business summary. Answers depend on paid-order records, current inventory, recipe configuration and migrations 0007/0024 being applied.

Revenue reports include paid orders only. Revenue less recorded expenses is not net profit and may exclude food costs, taxes, fees and unrecorded expenses. Assistant answers are informational and should be checked before business decisions.

## Validation
Run `npm test` and `bash -n` across scripts. TypeScript/ESLint/Next production build and live Supabase/RLS tests require the project lockfile/dependencies and a configured staging environment; they are not represented as completed here.
