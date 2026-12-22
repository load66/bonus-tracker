# Smart bank-offer ranking — v3.6.60

Bank offers are ordered from the best **verifiable opportunity to review** to offers with known blockers. The default algorithm runs on every render and after official availability/feed updates. It does not calculate or claim unconditional personal eligibility.

## Priority and monetary sort

1. **Top matches**: an exact product audience, no known blocker in saved tracker history, and a fresh official verification indicating that the selected state is included or truly nationwide without additional geographic conditions. Sort by proven official bonus amounts descending. Exact bonus amounts outrank advertised maxima (up to) and unverified headline amounts.
2. **More bonuses, unverified eligibility**: no known account/cooldown blocker, but official area applicability or other evidence is missing. Prefer officially supported fixed amounts, then higher headline values clearly labeled unverified.
3. **Tracker cooldown pending**: next supported tracker review date first, then verified fixed bonus descending. A cooldown date never grants eligibility.
4. **Requirements need review**: open accounts, nonrepeatable or ambiguous product/customer status, unavailable tracker dates, or unclassified product audience.
5. **Outside selected area**: explicitly excluded geographic offers are hidden in the default For you view and remain available under All states. Officially expired offers are excluded.

Current-area defaults remain Missouri, with the state selector editable. Official scope evidence expires within 24 hours; if stale or unavailable, the ranking drops the offer out of Top matches. Current feed refresh and official availability checks trigger recomputation; the ranking never writes financial records.

An official document alone cannot establish a user's personal bonus eligibility. Before applying, confirm product/account eligibility, prior/current customer disqualifications, location and membership, promo code, exact qualifying activity and deposit definitions, and the enrolled version. Only exact promotion-specific evidence may justify any such decision.

No automatic offer action, bank application, account migration, or saved-terms override is performed. Unit and browser regression tests include a blocked high-dollar offer, a future-cooldown high-dollar offer, unverified large headlines, fixed versus up-to amounts, and zero personal financial writes.


## New or modified offer holdback (v3.6.61)

Offers with New, Increased, or Updated badges, or an evidence change record, remain in Requirements need review until the current exact official fixed bonus, eligibility, qualifying activity, and fee/waiver wording have been independently reviewed. Unverified large headlines and expired evidence cannot leap above stable current top matches. Sorting never writes tracker records.


## v3.6.65 — proof-backed Top matches

Official state availability is necessary but no longer sufficient for the Top matches group. Its reward must have a current (maximum 24-hour-old), offer-scoped official promotion source and exact fixed bonus amount, plus sourced eligibility and qualifying-activity wording. An official fee source must have applicable monthly-fee or waiver wording. The offer must not have pending changed evidence, an unsupported upper-bound tier, or a source-monitor warning for that same exact official URL.

When any evidence is missing, otherwise-applicable offers remain discoverable under **More bonuses · eligibility unverified**. New or increased offers with incomplete evidence remain in **Requirements need review**. They do not leap above documented fixed-value bonuses. Unresolved source-change warnings demote only matching official document URLs, never other offers from the same bank based on a broad name match.

Fresh page checks and document quotes do not prove that a user personally qualifies. The tracker does not write, replace, or migrate saved offers as a result of source evidence or ranking.

## v3.8.33 application windows and product checks

Offer cards now compare the verified official application deadline (or explicitly identified source-reported date) with the latest recorded review date. The date difference is calendar days from review (or today when reached), not a guarantee of bonus eligibility. A deadline earlier than the review date is a blocked review, the same day is labeled, and a window of three days or less is highlighted. Missing/invalid dates and quote freshness remain unverified. Upcoming review rows route directly to bank offers.

Consumer/business audience is separate from checking, savings, money market, CD, combined, and investment product classification. Saved unnamed products remain unknown. A fresh, narrowly scoped official eligibility quote can exclude a known unrelated account type from that particular comparison; broader or incomplete evidence never discards cross-product history. For explicitly named products, the matching date comes from that record's own canonical rule, not a different product's newer saved policy. Current source-backed lookback clauses are evaluated independently using canonical rules on temporary read-only projections of relevant current and prior saved cycles. Missing required milestone dates remain unresolved, and the latest known review date retains older recorded restrictions. No saved rules or historical records are edited. The offer overview is not a validated application or substitute for full enrolled terms.

The optional Deposit product editor stores a user-confirmed fixed category on that account cycle only; legacy records are not rewritten. Explicit different products are excluded from replacement candidates and separate saved eligibility-policy cache identities; unknown types require review rather than assuming a product. The private export includes this category. The existing bonus JSON import contract remains unchanged; product classification is a local review field, not evidence of bank terms.

## v3.8.34 review shortcuts
The Bonuses tab summarizes the current search/audience/product/area results with All results, Review now (recorded tracker date reached), Ends soon (known reported or official deadline within seven days), Cooldown and Needs review. Counts overlap intentionally; the existing evidence-first groups remain intact and near deadlines sort within groups. No personal eligibility is inferred. A direct tracker-to-offer link resets view filters. Source-reported rewards remain labeled, and official fee and promotion links require fresh exact matching evidence.

## v3.8.35 Missouri view and related source reports
The default For you view hides source-reported and currently verified geographic exclusions. The selected state is editable; declared state lists at the beginning or in the collector's region field / parenthetical headline suffix are treated as source reports, never official evidence. Unknown scope remains available and explicitly labeled, ranked behind geographically relevant explorations; Area listed only and Near me omit it. All states restores exclusions for inspection. Churn matches also excludes known out-of-area promotions. Source geography is not personal eligibility or membership verification.

After exact per-post evidence validation and ranking, similar unverified source listings with matching bank aliases, product, audience, reward wording, geographic scope, access qualifiers, date and tracker review context share a display card. The card retains original headlines and links for independent review; different amounts, audiences, products, restrictions, dates or official proof stay separate. No feed fingerprint, individual source evidence, eligibility or financial history is rewritten. Counts represent display cards; source listing counts remain labeled.

## v3.8.36 grouped source variants
After exact per-report scope and review filtering, listings with the same explicitly identified bank family, audience, deposit product and displayed reward have one outer card, even when source dates, geography, official proof or restrictions differ. The group is not a newly verified promotion. Each exact source variant has its own independently rendered deadline, area, fee, proof, tracker match and links under Compare listings and terms. Different amounts, banks and products remain separate. Review shortcut counts count grouped cards after exact-source filtering, so an unknown deadline never inherits another report's date. In mixed-area All states results, source labels remain separate. No evidence or records are merged or mutated.

## v3.8.37 conservative churn-blocker view
The default Hide known churn blockers toggle is a display preference, not a bank eligibility decision. A source report must match the explicitly identified bank family, personal/business audience and a known single deposit product on each relevant record. Only a supported future review date without unresolved current clocks or a validated permanent lifetime restriction with a confirmed paid bonus qualifies. Prior per-offer/member caps do not establish lifetime exclusion. Unnamed or combined products, open accounts, ambiguous identities, missing dates, new/changed/targeted promotions, stale/current unclear evidence and unrelated or shorter newly verified lookbacks remain reviewable. A fresh exact product-specific current clock can establish a future blocker independently of old dates. Current eligible dates automatically reappear when reached. Filters operate on exact source variants before grouping; a blocked listing cannot hide another potential offer with the same reward. Blocked and Cooldown shortcuts always reveal their matching listings, and toggle off restores all scoped results. No saved records, public data or canonical rules are changed.
