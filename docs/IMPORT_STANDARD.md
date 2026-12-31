# BonusTracker JSON generation standard

Adopted October 13, 2026; revised October 29, 2026. Applies to every future BonusTracker import for Philip, including new conversations. Compatibility baseline: BonusTracker v3.6.95, strict numeric schemaVersion 3, and financialRules version 1, 2, 3 or 4. Existing schema v1/v2 records remain compatible; they are not the standard for new generated files. This document is a generation standard, not an importable offer or a claim that any bank's terms have been verified today.

## Active runtime policy (v3.8.15)

Early account-termination service fees are no longer a tracked rule. Do not generate, validate, display, or request confirmations for early-closing service-fee amounts or fee-only waiting periods. Preserve original disclosure text and existing legacy fee fields in historical entries and backups without using them to determine safe-close dates, qualification, repeat eligibility or bonus retention. Continue tracking monthly/required-companion maintenance fees, independently stated keep-open periods, bonus forfeiture/clawbacks, actual closure dates, and future eligibility. Older historical sections below describing an early-closing-fee gate are superseded by this policy.

## Mandatory per-bank research and autofill

Read [NEW_BANK_IMPORT_PLAYBOOK.md](NEW_BANK_IMPORT_PLAYBOOK.md) alongside this standard and the current financial-rule contract before generating any new bank/product/cycle file, whether the user pastes all T&C or provides only a bank name or offer link. The assistant researches the specific applicable official promotion, enrolled terms and complete bank/companion fee schedules, checks every churn restriction and current-customer exception, and fills all **source-verifiable** supported bank-card fields (requirements, timing, fees, waivers, payout, closure, future eligibility). The user need not manually research the bank. When the user opens, edits, closes, or reopens an account, recalculate projections from the same canonical engines using confirmed events; never invent activity or reuse another bank's rules. Officially documented unconditional **no early-closing fee** is displayed plainly and clears its fee check; an unlisted fee remains unconfirmed, and a fee-free closure does not mean no bonus clawback.

## Responsibility and release rule

The assistant researches the official promotion and fee schedule, resolves the applicable product and enrollment terms, generates the JSON, and verifies its import and calculations. The user supplies the offer/enrolled terms and actual account events. The user should not have to fill in researched rules manually afterward.

Do not hand over a finalized import when an unresolved term could change the bonus amount, required activity, fees, closure safety or repeat eligibility. State what is unconfirmed and what source or enrollment detail is needed. Unknown is never converted to zero, no fee, no restriction, a fabricated date or confirmed eligibility.

## Required contents

| Area | Generation requirement | Current supported fields |
|---|---|---|
| Identity | Exact institution, applicable account/product, personal/business category, verified bonus or selected tier, actual opening date | `bank`, `accountType`, `bonus`, `opened`, product wording in `tcSourceRaw` |
| Provenance | Official promotion and applicable fee-schedule URLs, verification date, complete original promotion wording | envelope `verification.promoSourceUrl`, `verification.feeScheduleSourceUrl`, `verification.termsVerifiedAt`; `entry.tcSourceRaw` |
| Requirements | Exact qualifying deposit/activity definition, amount, transaction count, every recurring period, balance requirement and enrollment/promo-code condition | `completeBonusText`, `requiredDaysText`, `fundingAmount`, `fundingAmountText`, `fundedDays`, `promoCodeText`, `customTimers` where representable |
| Timing | Exact deadline anchor and unit; distinguish calendar days, business days and calendar months; distinguish enrollment from opening | `reqDays` only for a supported day-based rule; `requiredDaysText`, `couponEnrollmentDate`, `offerEnrollmentDate`, supported timer start/date fields |
| Payout | Exact trigger, waiting period, applicable maximum window and keep-open/good-standing conditions | `payoutTimingText`, `completeBonusText`, `closeRuleText` |
| Monthly fees | Applicable maintenance charge, frequency and all alternative or combined waiver conditions | `monthlyFeeYNText`, `monthlyFeeAmountText`, `monthlyFeeFrequency`, `monthlyFeeWaiverType`, `monthlyFeeWaiverAmountText`, `monthlyFeeWaiverText`, `avoidMonthlyFeeText` |
| Companion accounts | Required membership/share/savings account, minimum retained balance, its fees and waiver conditions, and any membership-only exception | Full applicable terms and explicit companion wording in supported requirement/fee-waiver text fields; never conceal these facts only in `notes` |
| Closure | Early-close charge, bonus forfeiture, hold period, exact anchor, contractual keep-open condition and separately identified safety buffer | `earlyCloseFee`, `earlyTerminationFeeText`, `closeRestrictionType`, `closeRuleBasis`, `minHoldDays`, `closeBufferDays`, `closeRuleText` |
| Repeat eligibility | Every applicable restriction with its scope, exact basis, period/unit, evidence and any closure prerequisite | `eligibilityRules`, `churnability`, `churnable`, `sourceEligibilityBasis`, `churnPeriodValue`, `churnPeriodUnit`, `currentCustomerExcluded`, `mustCloseBeforeReapply`, evidence text fields |

Use only the deployed runtime's recognized fields and values. New generated files must use numeric schemaVersion 3 and financialRules version 1, 2, 3 or 4. Include feeScheduleRaw and the complete financialRules package. Do not invent top-level properties or silently downgrade to bypass a failed validation. Checklist and arbitrary AI metadata remain unsupported import fields. Account-scoped companion objects are supported only inside financialRules.accounts, with explicit required status, charge, waiver logic and original evidence.

Preserve the enrolled promotion when current public wording differs. Identify the relevant version and enrollment period. Source URLs and dates alone do not prove the chosen product or offer applies.

## Evidence and unknowns

Capture the exact supporting wording for eligibility and closure anchors. Keep fee evidence with the applicable fee and waiver fields, its official source and verification context. Keep original terms separate from interpretation. Explicitly distinguish a bank's stated rule from an assistant safety buffer.

Do not label an offer repeatable without supporting terms. Capture all repeat restrictions and let the canonical engine choose the latest applicable eligibility date; a missing required anchor blocks a confirmed date. Apply closure prerequisites and product/customer scope. Do not silently equate enrollment and opening unless the source and importer-supported fallback justify it.

Distinguish fee-schedule research from the user's actual fee-review acknowledgement. Do not mark requirements complete, bonus received, account closed, deposits qualified or waiver conditions satisfied merely because the terms have been verified. Actual event dates require the user's confirmation.

A required savings/share account can create a fee risk even when checking is free. Keep each account's charge and minimum distinct; do not put a combined descriptive string in a numeric field that the engine might misread. If the current format cannot faithfully represent a material rule, flag the compatibility gap and implement/test the schema support before finalizing the import.

## Structured financial-rule contract and cross-conversation procedure

At the beginning of each import task, load this current standard and the current repository docs/financial-rules-v1.md from load66/bonus-tracker. Read repository AGENTS.md. If the discoverable skill is available, use $generate-bonus-import. Confirm that the deployed version supports the intended schema. Do not substitute recalled conversations, stale sample JSON, or an earlier downloaded standard for the current files. If authoritative instructions or runtime support are unavailable, report that gap rather than guessing a finalized import.

The financialRules package requires a selected bonus tier, one primary account, every applicable companion account, all scoped requirements, payout conditions, and closure restrictions. Original fee/membership text belongs in feeScheduleRaw; original promotion text remains in tcSourceRaw. Quotes must be exact source excerpts. Currency amounts, counts, periods, ALL/ANY expressions and supported balance metrics are typed, not extracted from display wording at answer time.

Preserve minimum-daily, average-daily and statement-ending balance distinctions. Keep a membership retention floor separate from a fee-waiver threshold. Never translate a calendar month, business-day deadline or statement cycle into an approximate calendar-day count. Unsupported material rules need review or implemented schema support. Match structured closure and payout rules to existing tracker calculation fields; conflicting imports must fail.

Run node scripts/validate-entry.cjs /absolute/path/ENTRY.json against the current checkout. Retain the actual successful validation receipt with the working task. It verifies strict intake, the review/save projection, original fee text and actual AI context. A failing receipt or unresolved material requirement blocks final delivery. Source presence and numeric checks are not proof of every semantic interpretation: verify product, selected tier, evidence applicability and enrolled promotion before the technical test.

Keep this document, the repository mirror docs/IMPORT_STANDARD.md, contract docs/financial-rules-v1.md and the generate-bonus-import skill synchronized. Update them only with an implemented and tested runtime change. A new conversation still needs to load the standard; the importer's rejection gate provides a second independent check if a generator overlooks it.

## AI context contract

Important rules belong in supported requirement, payout, fee, closure, eligibility or full-term fields. Notes are excluded from Ask AI and must not be the only source for a material rule. Account numbers, credentials and other personal identifiers do not belong in the terms/evidence package.

For structured entries, Ask AI prioritizes the validated financial-rule evaluation, applicable quotations and explanation boundary; ambiguous legacy fee and requirement strings are excluded. For legacy entries, the adapter includes supported requirement and funding wording, complete fee-waiver fields, closure evidence, canonical normalized eligibility rules and conditional states, custom reminders, source verification metadata, canonical closure checks/dates and task counts. Structured rules take priority over raw promotion terms. Up to 10,000 characters of terms are included within a request budget that reserves space for a full question; any shortened field or omitted term passage is explicitly marked. Therefore, a richer JSON does not by itself guarantee every field reaches AI: verify the actual context projection. Put concise applicable rules in their proper fields and confirm the adapter reads them; extend and test the adapter when needed. Never assume that text omitted by truncation was reviewed.

AI explains saved facts, cites its supporting fields and identifies missing information. It does not replace the date/fee engines, confirm live bank activity, establish current eligibility or automatically modify the entry. Additional JSON detail improves evidence; it is not a guarantee of correct AI interpretation.

## Verification before delivery

1. Recheck official source applicability and the promotion/fee version.
2. Generate schemaVersion 3 with financialRules version 1, 2, 3 or 4, exact promotion/fee source text and only supported entry fields; run the current strict validator.
3. Test the review-and-save round trip in an isolated context; compare important fields after saving.
4. Test each deadline anchor, repeat rule and applicable closure/fee restriction against the canonical engine. Include end-of-month/calendar-month behavior, missing anchors and recurring-period cases when relevant.
5. Confirm timers, requirement wording, closure readiness, fee review and repeat countdown agree. Do not let a generic buffer replace the bank's verified restriction.
6. Inspect the actual Ask AI facts for fee amount/waivers, companion requirements, payout and eligibility. Flag any unsupported or omitted material field.
7. Confirm a new import does not overwrite existing records. Repeat-bonus replacements require the normal explicit review flow.
8. Deliver the verified offer-specific JSON with a short summary of key requirements and any remaining limitation.

No offer-specific financial values or dates have been invented in this standard. Each future import must be generated from its own verified sources and the user's actual enrollment/account information.
## Optional date cushion

From runtime v3.4.64, the app adds a two-calendar-day optional cushion after the latest supported repeat-eligibility restriction. Keep the bank restriction and its exact anchor unchanged. This does not extend qualification or payout deadlines, verify an unresolved legacy rule, or replace a separately saved account-closure buffer. Legacy Lafayette Boost300 closure uses six calendar months plus two days; structured closure terms continue to control their own saved buffer.

## Per-offer eligibility editor

From v3.4.65, the account editor exposes all six existing eligibility anchors, exact calendar days/months/years, multiple saved restrictions, source wording, product/customer scope and negative-balance closure conditions. It uses the same eligibility engine as imports. A user can explicitly copy a known opening date into enrollment; missing dates remain unresolved. Changing a rule's anchor clears its old explicit anchor date. Preserve every applicable restriction and select the latest clearing date; a bank name alone never establishes the applicable rule. These controls do not create new schema fields or make unverified legacy terms verified.

## Financial rule version 2 (runtime v3.4.67)

SchemaVersion remains 3. financialRules version 1 remains supported unchanged; use version 2 for the following additions.

- Balance-waiver metrics `minimum-beginning-day-balance` and `average-beginning-day-balance` preserve exact beginning-of-day wording. They are distinct from daily balance, average daily balance and statement-ending balance. Their evidence must explicitly establish the selected metric.
- An unconfirmed early-close charge uses `closure.earlyCloseFee: null` only with `restrictionType: "manual-review"` and `basis: "manual"`. Retain the applicable official closure condition, original fee source evidence and an explicit explanation that the charge is unconfirmed. No zero-fee claim is made. Legacy numeric `earlyCloseFee: 0` is only a compatibility projection, never the authoritative charge. The structured null remains authoritative through import, review, save, backup and AI context.
- Such an account can be imported for tracking known requirements, but closure remains blocked and no safe-close date may be shown, including after payout. This is a validated tracking import with an explicit unresolved closure check, not certification of complete closure terms or personal bonus eligibility. New offers still require exact bonus, activity, fee and waiver terms. Other unresolved material rules must not be finalized.
- Research drafts are rejected with a draft-specific error before eligibility parsing. Generate a proper BonusTrackerEntry envelope with every applicable eligibility rule. Ordinary account closure wording does not create an additional account-ownership lookback.

## Immutable historical T&C cloud archive (v3.6.14)

Every saved enrollment, replacement, and later correction must retain the original promotion wording, the original fee schedule text, structured financial/eligibility rules and companion-account conditions, bank/product identity, dates, official URLs and saved verification evidence. Never replace historical cycles with a bank's newer public promotion or fee schedule. The runtime projects those already-saved fields read-only and, when owner-authenticated Cloudflare R2 backup is available, uploads content-addressed, immutable terms snapshots through `/api/bonus-tracker/terms`. Uploads are SHA-256 readback verified, do not mutate the tracker, and are retained independently of rotating recovery snapshots. Cloud terms are accessible through Archive > Cloud T&C history. Failed/unsynced versions must never be shown as verified. Legacy terms missing from all existing records cannot be reconstructed from public sites without original-enrollment evidence. The JSON schemaVersion 3 importer and canonical financial-rules/eligibility/closure engines remain unchanged; run strict import and cloud regression suites before each release.



## Estimated bonus arrival (runtime v3.6.84)

Keep numeric `schemaVersion: 3`. Use `financialRules.version: 3` for an optional source-backed `payout.window`; rule versions 1 and 2 remain supported unchanged. Do not add a top-level estimated date, confidence field or display status. Generate original payout wording and exact evidence as before. For an explicit numeric range or a “within/up to” interval with a clear supported trigger, add:

```json
"payout": {
  "text": "Bonus is paid between the 90th and 120th calendar day after account opening.",
  "evidence": {"source": "promotion", "quote": "Bonus is paid between the 90th and 120th calendar day after account opening."},
  "window": {"basis": "opened", "unit": "calendar-days", "min": 90, "max": 120}
}
```

This is a synthetic rule shape, not a verified bank promotion. `window` contains only `basis`, `unit`, `min` and `max`. Bounds are nonnegative ordered whole numbers with a positive maximum. Bases are `opened`, `reqmet`, `enrollment` and `qualifying-period-end`; units are `calendar-days`, `business-days`, `calendar-months` and `statement-cycles`. The validator must recognize the original quotation's exact interval and trigger. An optional existing `payout.timing` must agree with the window's basis, unit and maximum. For “within 60 days after requirements are met,” encode min 0/max 60; do not manufacture a narrower earliest date. Retain conditions in payout text and original evidence. Distinct reward components with different clocks must not be combined into one fabricated window; preserve their separate wording and leave a single arrival range unresolved when it cannot faithfully represent them.

The canonical read-only `BTFinancialRules.estimatedArrival(entry)` derives start/end from confirmed saved account events. Display **Estimated bonus arrival: [start]–[end]** only when the source explicitly states both endpoints. For a *within N days* limit, display **Bonus payable by [end] · earliest payment date not specified**, without suggesting the bonus is already earned; never present the opening or completion date as a predicted payout. No confidence badge, new status label, automatic milestone completion or stored derived display string. Recalculate on every render after changed/cleared dates, restore or import. Remove the estimate after recorded payment or closure. Missing/invalid anchors, conflicting rules and ambiguous multiple clocks produce no range. A requirement checkbox or deposit ledger total never substitutes for confirmed all-requirements completion.

Calendar-day addition is date-only and timezone-safe; calendar months retain exact end-of-month clamping. Business days and statement cycles are retained exactly in JSON but remain unresolved without applicable bank calendars; never approximate them as fixed days. Qualification-period-end requires every scoped requirement to have an exact supported opening/enrollment deadline; use the latest deadline. Do not substitute the actual requirements-met date. Enrollment requires a recorded enrollment date and conflicting enrollment dates block the estimate.

Existing structured v1/v2 or legacy records may be adapted read-only from a single unambiguous saved payout interval/trigger. Invalid structured rules never fall back to legacy text, bank names or generic averages. Do not rewrite or upgrade historical records. Preserve the nested rule in import/review/save, portable/cloud backups, historical terms and AI context. Test strict import validation, both bounds and anchors, missing dates, corrected/cleared dates, month/year/leap boundaries, multi-clock rejection, no financial writes, receipt suppression and mobile Chromium/WebKit rendering before release.


## Source completeness and arrival validation (runtime v3.6.91)

For every future offer, complete the per-bank coverage ledger before generation: exact enrolled institution/product/audience/tier and enrollment period; every qualification amount/count, deadline anchor/unit and recurring period; primary and companion fees, membership/share minimums and ALL/ANY waiver conditions; exact payout trigger and interval; keep-open/clawback and early-close fees separately; every repeat-eligibility restriction and scope. Preserve dated fee changes and conditional rules without flattening them. Research and retain applicable original promotion text in tcSourceRaw and original fee/membership text in feeScheduleRaw, with HTTPS official source URLs, verification date and exact applicable quotations. A summary or populated field is not proof of completeness. Do not move material conditions into notes or discard original text because the AI context is bounded.

The mandatory scripts/validate-entry.cjs command now verifies identity, original source text, provenance, actual milestone dates, material display fields, complete structured financial rules and eligibility rules through review. Its receipt reports retained fields, original source character counts, a canonical arrival rule, computed range (when anchors/calendar permit), and UI/AI agreement. An unknown/vague or conflicting payout clock fails the generator gate even if both pre/post-import ranges are null. A missing actual event date may leave the range null while a valid source-backed clock remains present. Business-day and statement calendars remain exact and unresolved; never invent an event or approximate them. Existing strict material-term gates and the explicit manual-review closure-fee exception remain unchanged. A technical pass does not prove external source applicability or personal eligibility; separately review the complete coverage ledger against the enrolled offer.

New JSON must carry its own payout rule and source evidence; do not depend on public reference recovery. The read-only legacy recovery is limited to an immutable, officially verified enrollment-version fingerprint, including institution/audience, tier, opening period, offer expiration, explicit enrollment identity and exact qualification wording. Bank name/amount alone never match. Saved numeric clocks, source text and structured rules take precedence; invalid structured rules never use recovery. Partial matches and different offers stay unresolved. Recovery supplies only a conditional payout calculation and visible/AI provenance; it never upgrades an entry, rewrites saved terms or milestones, confirms deposits, receipt, eligibility or closure readiness. There is no general bank-name default or live-offer substitution.

Before delivery, test the actual source shape (including long quotations with qualification and payout clocks) and actual import receipt, not only permutations of a simplified fixture. Keep historical source evidence and all user records unchanged. Do not claim all phone records were audited from an older backup; state the backup scope and any unavailable newer records.

## Recorded eligibility planning policy (runtime v3.8.11)

Runtime planning and import validation are separate responsibilities. The app calculates the next-offer review date from the latest structurally complete eligibility rule recorded for the same canonical bank family and personal/business audience. The newest policy-specific timestamp wins; otherwise the newest account-opening date identifies the offer vintage. A later payout or closure does not make an older offer rule newer. The projection is read-only and never rewrites an older account.

Exact recorded eligibility wording is parsed before a legacy year shortcut. For example, a recorded 365-day ownership lookback remains 365 days rather than being silently converted to one calendar year. Multiple recorded restrictions must all clear, conditional rules remain unresolved until their condition is known, and the existing two-day planning buffer remains separate from the bank's period. A missing basis, duration, anchor date, or supported condition produces **Add eligibility rule** and no date.

Future generated imports must still pass strict source validation and retain exact quotations and provenance. That gate protects import quality; it no longer creates a separate user-facing verification or confirmation requirement for ordinary app calculations. A reached date means review the current offer before applying, not guaranteed personal eligibility.

 
## Calendar-exact bonus retention for future imports (financialRules v4)

When enrolled official terms require a fixed number of **calendar months** the account must remain open, generate `financialRules.version: 4` and `financialRules.closure.hold: {"basis":"opened","value":12,"unit":"calendar-months"}` with a direct supporting exact promotion quotation. Keep `minHoldDays: 0`: never approximate twelve months as 365 days. Preserve the `closeBufferDays` assistant cushion separately from the contract. The tracker derives anniversary and closure-review dates from the actual opening date and recalculates after record edits. A review date is not a Safe to Close decision.

Where the applicable fee schedule does not explicitly confirm no closing service charge, keep `financialRules.closure.earlyCloseFee: null`, `restrictionType: "manual-review"`, `basis: "manual"` and a source-backed fee disclosure quotation. Preserve bonus clawback separately in closure wording. A manual fee review must block Safe to Close even after the 12-month hold and bonus receipt. The calculation must not invent observed deposits, account activity, bonus receipt or eligibility dates. The bank's 12-month retention clock is separate from its 24-month bonus-received and 12-month account-ownership lookbacks for future churn. Run the current strict import validator and both browser engines before declaring an import ready.

## Source-backed balance measurement and payout presentation (v3.6.95)

For a tier whose official enrolled source expressly defines numbered days from opening (for example, days N–M), preserve the original quotation in `financialRules.requirements[].evidence.quote` with `kind: "balance-hold"` and the selected qualifying average-balance amount. The reader derives both window endpoints from the confirmed account opening date; never hardcode a bank-specific schedule or assume an unstated start. Display both dates, clearly distinguish the *official* measurement window from an *advisory* pre-funding buffer, and never mark a deposit, tier or requirement complete from a calculated date alone. The amount is a **combined average** when the offer says so, not an independent daily minimum or a mandatory single-account threshold. A displayed account balance without posted funding evidence is only an observation.

If the enrolled payout term merely says *within N days of opening*, preserve that contractual upper limit; do **not** label the account-opening day as a meaningful expected payment date. Display the payment deadline and state that the earliest day is unspecified. Keep independently documented churn lookback periods visible, including both payment-receipt and account-closure clocks when the offer requires both. No invented user events, daily balance history, bank holidays or automated completion stamps.


## Requirement-day review integrity (v3.6.95)

Keep `reqDays` equal to the supported calendar-day requirement duration. A descriptive `requiredDaysText` can begin with a currency amount or contain a year; neither is a duration. Review/save must preserve the explicit day count and original text. Numeric-only input and one unambiguous explicit calendar-day duration are supported; ranges, conflicting durations, business days and calendar months must not become a guessed calendar-day count. Run the strict validator against the actual generated file, not just a simplified fixture.


## One-use-per-member offer caps (runtime v3.8.21)

Treat an exact offer clause limiting one stated bonus per member, customer or person as non-repeatable for that enrolled offer. Retain its source wording and offer scope; do not turn it into a bank-wide lifetime ban. A separate prior-account-closure lookback governs initial eligibility and does not override the one-bonus cap. A per-year, per-month or other recurring cap is not non-repeatable. Keep numeric schemaVersion 3 and existing financialRules versions unchanged; validate the actual import against the compatible deployed gate. Do not manufacture lifetime wording to pass validation.


## Applicant actions and minimum standing periods (runtime v3.8.22)

Keep explicit minimum account-open/good-standing periods in the source-backed financial requirements and closure rules. Show these as waiting-period notes, separate from applicant action checkboxes; elapsed time or checked actions never confirms qualification or payout. For an other-kind requirement, recognize only an exact source-backed opening-based calendar-day standing/open period with no amount, transaction count or recurrence. Preserve unsupported conditions as unresolved rather than guessing dates. Name the enrollment service and retain single-deposit minimums versus aggregate deposits. Keep concise action wording separate from raw terms and explanatory warnings. Conditional inactivity charges remain distinct from ordinary monthly maintenance fees and opening share deposits. Existing schema versions and stored records remain unchanged.

### Product review metadata (v3.8.33)

A local optional Deposit product selection distinguishes checking, savings, money market, combined, CD and investment records. It is not an additional required import field and does not change the strict JSON import allowlist. Missing product remains unknown; an edited product never rewrites prior cycles. Validate exact product and consumer/business scope from official evidence before suggesting an offer or using the manual editor. Existing full-file backups retain exact stored records, including any user-selected product category.

## One-tap verified entry delivery (runtime v3.8.47)

SchemaVersion remains numeric 3. After running the strict validator, generate the private URL locally using `node scripts/entry-link.cjs ENTRY.json`. This runs the existing validator and the new link intake validator. The transport is `https://load66.github.io/bonus-tracker/#btadd=v1.<base64url>`, using unpadded base64url of the exact UTF-8 JSON envelope. The limit is 24,000 encoded characters; if the complete source-backed record cannot fit, deliver the validated JSON file. Never strip evidence to fit. Fragments are not sent to the web server, but the link is not encrypted; share privately. No credentials, private history or later lifecycle events in this new-entry transport. Confirm actual opening/enrollment dates first. A pre-opening offer remains research only.

The app removes the fragment before showing the twelve-category review. Explicit Add Entry is required. Existing account cycles use normal explicit replacement review; a repeated opening is blocked. The receipt is read from the actual saved record. Review and receipt include a complete local text download with the sources and exact structured rules. Validation does not itself establish personal eligibility or external source authenticity. Legacy JSON/HTML import remains supported.

## Stage-gated factual lifecycle (v3.8.48)

New verified links require the actual opening date and applicable enrollment anchor plus validated saved rules. Missing source facts use the explicit opening review path in the normal file editor; an unopened draft is not an active qualification. A user can record an actual out-of-order event with an explicit review reason. It does not infer an earlier date, mark pending requirements complete, or certify eligibility or closure readiness. Completion requires actual user confirmation of all applicable requirements for the selected reward (including alternatives, counts/recurrence, qualifying sources and balance/standing periods). Optional personal tasks are not qualification requirements.

Partial payments are exact actual posting-date/amount receipts inside the existing account record, not new import terms. The selected reward and original terms remain unchanged. The user must explicitly confirm all reward components were paid to record the final milestone; totals alone cannot do this. Split payout clocks still must not be fabricated from multiple component source terms. Tax projects each actual receipt by year, and correction/void preserves prior evidence. Actual closure can be recorded with an explicit unresolved-review reason; normal closure review uses canonical retention, payout, hold and relevant monthly/companion fees, never the retired early-closing service-fee gate. Original histories and the schema-3 entry import contract remain unchanged.

### Multiple deposits and aggregate thresholds

Preserve the exact selected offer's required deposit count separately from its aggregate amount, per-deposit minimum, recurrence, qualifying source, and applicable deadline. A count plus a combined amount means both conditions matter; two or more deposits are not interchangeable with one deposit of the entire total. Requirement labels and attention guidance must retain material count and amount together, showing minimum wording only where supported by exact terms. Retain complete source wording and independently review user-confirmed dated deposit records; neither the ledger nor a checked task alone establishes actual bonus qualification. An incomplete local ledger prompts review, not automatic denial of independently bank-confirmed facts. This applies generically to every saved structured offer.


## Explicit promotion completion and discretionary incentive lookbacks (v3.8.57)
A payout interval tied to meeting/completing expressly named promotion, offer or bonus requirements uses the confirmed all-requirements-met date, not the first deposit or opening date. An exact cash-incentive lookback expressly measured since the most recent payment supports a conservative bonus-received review clock. Preserve discretionary wording, its cross-relationship scope, any independent closure lookback and original quote. The review date is not an eligibility guarantee; confirm the latest applicable incentive payment across relationships and current bank policy before applying again.


## Fee-period countdowns (v3.8.57)
Store confirmed fee-period end dates on the current record in the app's fee card, not in a generated offer import. A monthly maintenance fee does not prove a 30-day fee period. Enter the bank-confirmed date for each relevant account; unknown periods remain unset, elapsed periods require the next confirmed date, and fee-period countdowns never attest to a waiver or bonus qualification. New bonus cycles do not copy these dates.
