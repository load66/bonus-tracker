# Bonus tax estimate — v3.8.40

## Private direct setup link (v3.8.40)
For a reviewed pay screenshot, an assistant can generate a private link with a URL fragment `#bttax=BASE64URL` containing an ASCII JSON object with exactly: format `BonusTrackerTaxSetup`, schemaVersion 1, supported taxYear, nonfuture asOfDate within year, annualOrdinaryIncome (nonnegative dollars/cents, projected nonbonus taxable income before standard deduction), filingStatus and stateResidence. No raw paystub, SSN, withholding inference, other identifiers, arbitrary fields, network operations or server persistence. The encoded value is not encrypted; share only with the owner. The fragment is never part of the HTTP request; the app removes it with replaceState before displaying the preview. No tax inputs or bank records change until the owner reviews and selects Apply & remember on this device. The existing private local profile is validated and read back; previous tax adjustments, other years, filed-return rates, history, CSV, export and backups remain separate. Cancellation and malformed links leave inputs unchanged. Startup and hashchange are supported; no forced service worker reload while review is pending. Existing JSON import remains available.
## Quick bonus-only planning (v3.8.39)
Opening Tax displays annual gross paid bonuses, estimated federal and state reserve, combined reserve and estimated net take-home from the exact deduplicated paid receipt ledger across both audiences. Current-year income and confirmed state details, if supplied, are used to compute the incremental tax (tax with bonuses minus without); withholding is not required. If no complete current-year income estimate exists, use the most recent explicitly confirmed filed return on or before the selected year to derive federal and state marginal planning rates. The user enters filing year, filing status and taxable income from Form 1040 line 15, and individual Missouri taxable income from MO-1040 line 29Y or 29S (or a confirmed marginal state rate for other states). 2024 federal bracket thresholds from IRS Rev Proc 2023-34 and MO chart from 2024 MO-1040, 2025/26 existing official schedules; unknown rates are never invented. Store only confirmed bracket rates, state choice and return year in the existing excluded device-local profile key, not raw return amounts or any return file. Current-year estimates remain opt-in local profiles. Do not automatically carry a future return into a previous year or assume a tax rate without a basis. The detailed calculation and paycheck JSON import remain optional/collapsed. No records, CSV, backup or cloud keys are changed. A prior-return rate is an approximation and may not reflect bracket changes, income changes, deductions or residence in the selected year.
Sources: https://www.irs.gov/irb/2023-48_IRB and https://dor.mo.gov/forms/MO-1040%20Print%20Only_2024.pdf .
## Purpose and boundaries
The Tax tab retains the existing read-only receipt ledger, source reconciliation, Personal/Business filters, prior cycles, and full-year CSV export. It adds a **planning estimate**, not a tax return, tax filing, or a verified IRS balance. Do not represent a calculated result as an IRS bill.

The only automatically supplied tax amounts are completed bank bonuses with an actual received date on or before the user's device date, including retained previous cycles, deduplicated using the existing `taxReceiptRows` policy. No unearned bonus, projected bonus, account opening date, or future-dated receipt enters the estimate. As of v3.8.38, the audience filter changes only the receipt list; the tax estimate and full-year CSV always include both audiences.

User provides filing status and *other annual ordinary income before standard deduction*, excluding the tracked bonuses. The initial calculator never guesses income, withholding, credits or filing status. It compares progressive federal **ordinary-income** tax before and after including recorded taxable bonuses, across the exact brackets, calculating the additional tax to set aside. A second number shows approximate total federal income tax *before payments*. Only when the user enters projected full-year federal withholding does the UI show a possible federal balance/refund after withholding and separately entered estimated tax payments. Do not conflate incremental tax with net refund or total liability.

The optional advanced controls allow a user to exclude recorded receipts that are not taxable to them, enter actual/custom deduction instead of standard deduction and projected payments. Exclusions cannot exceed total tracked receipts. Partial dollars and all calculations use USD cents. By default income, withholding and filing inputs are memory-only. An explicit Remember on this device action saves only the selected year's scenario inputs in a separate device-local profile. Excluded from financial storage, backup/restore, CSV, eligibility export and sync; Clear tax inputs removes that year's profile. Raw pay snapshots are never stored.

## Federal tables
This self-contained calculation uses seven progressive ordinary-income rates (10%, 12%, 22%, 24%, 32%, 35%, 37%) and annual limits for Single, Married Filing Jointly, Married Filing Separately, and Head of Household. It supports **tax years 2025–2027**. Other years explicitly disable numeric estimates rather than recycling old tables. 2026 standard deductions are $16,100 (Single/MFS), $32,200 (MFJ), and $24,150 (HOH). 2025 amounts are $15,750, $31,500 and $23,625.

Authoritative IRS references:
- 2026 ordinary federal tax bracket tables and standard deductions: https://www.irs.gov/irb/2025-45_IRB
- 2025 schedules, standard deductions and bracket method: https://www.irs.gov/filing/federal-income-tax-rates-and-brackets
- Taxable interest generally reportable even if no 1099-INT issued: https://www.irs.gov/taxtopics/tc403

## Deliberately unmodeled
This is an approximate **ordinary federal and Missouri income tax** estimate and does not model federal tax-table rounding, other state taxes, local tax, employment FICA, self-employment tax, alternative minimum tax, additional Medicare tax, net investment income tax, qualified dividends, long-term capital gains, refundable or nonrefundable credits, QBI, special deductions (including qualified overtime/tips), itemization eligibility, dependent deductions, age/blindness additions, alternate marginal interactions, capital losses, business-entity classification, backup withholding, IRS prior balances, interest or penalties. It does not assess due dates or quarterly penalties.

Classification of business account bonuses and other bank incentives is not assumed correct merely because a bonus appears in the tracker. Users must reconcile actual 1099-INT/1099-MISC and their accountant/return. Form reporting thresholds do not create nontaxable income.

## Regression requirements
- Published 2025/2026 tables, progressive thresholds and deductions for all filing statuses
- Marginal bracket crossings and excluded receipt behavior
- No numeric estimate without explicit income and filing status; no projected IRS balance without annual withholding
- No use of unsupported future year rates
- Read-only tracker, archive, historical cycles, backup keys and CSV unchanged
- Mobile Chromium/WebKit 320, 375, 390, 430px input navigation and no horizontal overflow

## Paycheck screenshot → reviewed JSON → estimate (v3.6.76)
The user sends a YTD payroll screenshot to ChatGPT; ChatGPT reads ONLY visible values, prepares a short strict `BonusTrackerTaxPayYTD` v1 JSON attachment, and explicitly leaves unavailable values `null`. The app **does not** need browser OCR, image uploads, provider AI calls, secrets, background jobs, or storage permissions. User chooses the JSON file in Tax, previews exact YTD figures and an **annualized projection**, and explicitly taps **Use this estimate**. The file is parsed locally in browser memory only; it is never uploaded, persisted, added to backups, linked to tracker history or sent to an LLM by BonusTracker.

Sample (synthetic, not user financial data):
```json
{
  "format": "BonusTrackerTaxPayYTD",
  "schemaVersion": 1,
  "taxYear": 2026,
  "asOfDate": "2026-10-09",
  "grossPayYtd": 50000,
  "federalTaxableWagesYtd": null,
  "federalIncomeTaxWithheldYtd": 4000,
  "totalEmployeeTaxesYtd": 9000,
  "preTaxDeductionsYtd": 5000,
  "postTaxDeductionsYtd": 750,
  "netPayYtd": 38000
}
```
All other fields are optional and, if unknown, `null`. `grossPayYtd` and `asOfDate` are required. Only `federalIncomeTaxWithheldYtd` provides the federal withholding amount. `totalEmployeeTaxesYtd` mixes Social Security, Medicare and state amounts, therefore cannot supply federal income tax withheld. Never substitute it.

The import checks the exact schema/version and tax year (2025–2027), ISO calendar date, non-future date, monetary types and cent precision, source bounds and conflicting withholding. It rejects unknown keys to avoid accidentally accepting instructions/identifiers from a pasted model response. No filenames/JSON bodies are logged or stored. After parsing, the app previews Gross YTD, pre-tax deductions, federal YTD income-tax withholding and both annual income and withholding **projections**.

When the pay screenshot has an explicit YTD **federal taxable wages** amount, use it as the wage basis. Otherwise, use **gross pay less reported pre-tax deductions** as an estimated taxable-wage proxy when the latter is available (401(k), eligible insurance etc.); otherwise, gross pay is a **rough** proxy. Do not label a derived amount as W-2 Box 1. Project annual income and withholding by `calendar_days_in_year / elapsed_calendar_days_to_statement_date`. This assumes a level pay rate until December 31, is sensitive to variable overtime/bonuses/pay frequency, and is not exact current or final IRS liability. W-2/tax return numbers may differ. User's other work, self-employment income, investment income, credits, tax-specific deductions, year-end 401(k), filing status, and payroll benefit eligibility cannot be read from these screenshots. User may still type or adjust estimates after import. No estimate is presented unless filing status is explicitly selected.

**No banking modifications:** Only the existing in-memory `taxEstimateDrafts` is updated when the user approves. `clear` removes the pay projection and manually entered values for the selected year. The Tax history, CSV, privacy guarantees, original federal ordinary-income brackets and years remain unchanged.

**Regression coverage:** strict parsing/no inferred withholding, gross vs proxy wage basis, estimated calendar projection, invalid/future year and bad JSON, preview-only, user-approved apply, no-write to tracked/backup keys, reset, and Chromium/WebKit mobile widths.

## v3.6.77: qualified overtime and exact taxable-wage review

**Overtime is never inferred from gross pay, a paystub without a qualified premium, overtime hours, or an AI guess.** The user optionally enters the eligible FLSA premium (for example, the extra half of legally mandated time-and-a-half overtime), supported by their employer statement or, in 2026, W-2 box 12 code TT. It is not total overtime wages. For 2025, employer disclosure differs; use the official 2025 Schedule 1-A guidance. Married filing separately cannot claim the deduction; maximum annual deduction is $12,500 for single/head of household and $25,000 for married joint returns (2025–2026). The tax engine applies the deduction *in addition* to the standard/custom deduction, both to the no-bonus baseline and to the with-bonus tax projection; applying the deduction only after bonuses would overstate or understate the bonus increment.

A provisional phaseout uses **$100 per completed $1,000** of estimated modified adjusted gross income above $150,000 ($300,000 if filing jointly), as instructed by IRS Schedule 1-A Part III; because the app does not calculate a complete return, it uses other ordinary income and taxable bank-bonus receipts as a **MAGI proxy** and flags above-threshold results for further review. No adjusted gross income tax-liability certainty is claimed. Qualified overtime is not automatically eligible merely because a taxpayer worked overtime: statutory qualification, valid SSN, employer reporting and the filing-status rule must be confirmed.

When previewing a reviewed pay-screenshot JSON, the user can expand **Have exact federal taxable wages?** and enter the separately labeled year-to-date amount when actually shown by the payroll app. The parser validates the number and recomputes the annual wage projection; pressing **Use this estimate** is still required. Invalid amounts prevent use, and canceling/removing the temporary pay review never alters existing financial records. No field is persisted or synced. Otherwise the tax estimate continues using the clearly labeled gross-minus-pre-tax proxy, not an unverified W-2 box 1 fact.

IRS authority:
- Updated August 2026 IRS qualified overtime FAQs (FS-2026-13), including W-2 code TT requirements: https://www.irs.gov/newsroom/irs-updates-faqs-on-qualified-overtime-deduction
- IRS Form W-2 instructions for 2026, box 12 code TT: https://www.irs.gov/instructions/iw2w3
- IRS Schedule 1-A Part III, 2025 line 19 rounding rule: https://www.irs.gov/pub/irs-prior/f1040s1a--2025.pdf
- IRS overtime overview and MAGI phaseout limits: https://www.irs.gov/newsroom/what-to-know-about-the-no-tax-on-overtime-deduction

Scope limitations remain: no credits, qualified tips, car loan interest, senior-specific deductions, ACA or other year-end tax adjustments are modeled. Eligibility and final W-2 Box 1 / Box 12 values must be confirmed at filing. On-screen figures remain illustrative, not actual IRS balance due.

## v3.6.78 — pay-period forecasting, repeat imports, and concise tax summary

The **BonusTrackerTaxPayYTD** JSON format remains **schemaVersion 1** for backwards compatibility with every prior imported file. Four new *optional*, strictly validated fields are supported: `payFrequency` (`weekly`, `biweekly`, or `monthly`), `nextPayDate` (YYYY-MM-DD, strictly after the as-of date), `federalTaxableWagesPerPaycheck`, and `federalIncomeTaxWithheldPerPaycheck`. The last two fields, if provided, must be amounts directly confirmed from the payroll source, not guessed by the image model. A pay frequency requires a next payday, and vice versa. Semi-monthly is deliberately not inferred from monthly because the rules for its two days may differ. Missing payroll details never cause invented paychecks.

Projection modes:
- **Calendar-average fallback:** existing annual projection (YTD × calendar-year-days / elapsed days) is retained for older JSON files or missing pay-period amounts. It stays explicitly labeled a rough projection, not a confirmed annual wage.
- **Pay-period explicit:** count dated, remaining paydays in the tax year based on the next confirmed payday and weekly, biweekly or monthly recurrence. Calculate total annual *estimated* wages = current YTD wage basis + remaining paychecks × confirmed taxable wages per paycheck. Do likewise for federal withholding if the per-check federal amount is known. When only one per-check amount is known, the other projection retains the calendar method.
- **Observed pay-period trend:** two *accepted*, increasing-date YTD screenshots of the same year and wage-basis category, with weekly or biweekly schedule, determine recent average per paycheck as the difference in YTD values divided by counted past paydays. This is applied forward only for projected future paychecks. No two YTD totals are added together. Negative YTD deltas, incomparable wage sources and missing actual paydays never infer a trend. Monthly schedules require a confirmed per-check amount, not a YTD-derived trend.
- With just a cadence and next date and no verified per-check value or comparable second snapshot, the engine correctly remains in calendar-average mode. Remaining paydates can be shown to explain the schedule without claiming improved accuracy.

The existing Tax JSON review now adds an optional **Improve year-end projection** disclosure with a schedule and pay amount fields. Each change is preview-only and requires an explicit **Use this estimate** to update the temporary Tax calculation. An incomplete or invalid schedule disables approval; it never silently drops values or overwrites the last applied estimate.

A second screenshot of the same tax year is compared with the last accepted one held **only in page memory**, showing *differences* in observed YTD wages and actual federal withholding, differences in projected annual wages and withholding, and (only when filing status plus annual withholding are available) the possible change in projected federal balance with the current bonus ledger and user tax settings. Older-dated imports are blocked from replacing newer accepted YTD snapshots, while same-date corrections are permitted without creating a new pay period. No snapshots are written to localStorage, cloud backups, CSV exports, sync endpoints, or account history; reloading the tab retains them within the open session only, while restarting/refreshing the page does not.

The Tax summary now prioritizes the potential IRS balance (or refund) above two smaller cards for incremental bonus tax and total ordinary-income tax. A short provenance line distinguishes paycheck-trend, explicit paycheck, calendar-average, and manual projections. Calculation details and assumptions are in an accessible expandable section. If no federal withholding is provided, no IRS balance is shown. It is still a simplified federal tax planning estimate, not a Form 1040 or actual IRS bill.

The recognized JSON file should contain only reviewed facts supplied by the user. No bank bonus, payroll, financial or identity data is committed into the public repo as a fixture. Synthetic tests cover weekly/biweekly/monthly payday counts, recent YTD comparisons, explicit override preference, calendar fallback, strict file validation, no double counting, privacy and mobile browser regressions.

## v3.8.38 result-first automatic tax summary
The Tax tab reads the deduplicated paid-receipt ledger every time it opens and after data changes. The summary first displays incremental federal and Missouri tax on bonuses; combined reserve only when both are calculable. Tax amounts and full-year balance/refund are separate, and withholding is not guessed. Expand Estimate settings for annual ordinary income, filing status, full-year MO residence, advanced adjustments and optional pay JSON. Device-only opt-in settings are validated by year and timestamp, excluded from all backup formats including legacy full backups; no previous-year assumptions are reused. Reset removes the selected year's copy. Source projections and raw pay files remain memory-only; remembering projected annual numbers explicitly saves the user's chosen scenario, not pay records.
Federal 2027 ordinary brackets and standard deduction: https://www.irs.gov/irb/2026-48_irb (Rev. Proc. 2026-35). Missouri 2025 and 2026: https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf and https://dor.mo.gov/forms/MO-1040%20Instructions_2026.pdf; current annual changes https://dor.mo.gov/taxation/individual/tax-types/income/year-changes/. Missouri uses its published whole-dollar tax chart, AGI proxy and eligible federal tax liability deduction capped at $5k for individual filers, with its own thresholds both before and after bonuses. It includes the HOH $1,400 exemption. Federal overtime deduction is below AGI, not subtracted from MO AGI. Federal custom deductions require a separate MO deduction input; other residency, joint spouse allocation and unsupported future MO years fail closed. Estimates omit credits and other state adjustments. The engine uses ordinary-income tax estimates before and after bonuses; actual liability and withholding may differ.
