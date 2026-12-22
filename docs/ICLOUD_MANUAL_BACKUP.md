# BonusTracker — manual iCloud Drive backups

BonusTracker stays on GitHub Pages. Its local accounts, history, datapoints, saved terms, tax information, and timers can be saved as a complete JSON file. A browser cannot silently write that file to iCloud Drive in the background; these backups require a user action.

## Migrate an existing phone

1. Open BonusTracker on the phone with your latest records.
2. Settings → Move to iCloud Drive → Save backup file.
3. In the iOS Share Sheet select Save to Files, then iCloud Drive. Save in a private BonusTracker Backups folder.
4. Open Apple's Files app, confirm the file is in iCloud Drive rather than On My iPhone, and allow it to finish uploading.
5. Return to BonusTracker, select Check file from iCloud, and choose that exact exported JSON file. The read-only validator compares the complete file against the current records.
6. Only after verification, select Switch to iCloud only. This turns automatic Railway cloud backup off on this phone without deleting old server backups.
7. Export again after material changes or at least weekly.

## Restore on a replacement phone

Open https://load66.github.io/bonus-tracker/ and choose Import backup file, then select the JSON from Files → iCloud Drive. Review the confirmation; restoration validates and writes records transactionally.

If the old phone no longer has its complete records but the private Railway backup does, recover those server records **before** switching off Railway. Existing server snapshots cannot be retrieved after the API is stopped.

## What still works

All local account recording and saved rules, source data, archives, timers, date calculations, and the GitHub Pages public bank-offer feed continue. Online AI answers, private cloud terms synchronization, live official-offer checks, and Railway usage details stop in iCloud-only mode. The static offers feed may become stale if its publishing pipeline is stopped.

## What is not changed

Railway services, R2 recovery objects, and any Trading Journal/LEAPS workloads are not deleted. This frontend migration does not stop shared Railway billing. Keep those services available until you have personally verified an off-device full backup and decided what to do with other apps.

The exported JSON contains sensitive financial information and is not encrypted by BonusTracker. Store it in a private iCloud Drive folder protected by your Apple Account. iCloud upload completion must be checked in Apple's Files app; the browser cannot independently verify Apple's sync status.

## Private eligibility summary

In Settings → Data, choose **Export eligibility summary** to share/download a small JSON with saved bank identity, personal/business type, recorded lifecycle dates, payout and amount, structured cooldown rules and calculated review date (including the saved policy buffer). It includes current entries and prior cycles; it omits account numbers, credentials, balances, raw source documents, notes, and transactions. It is not a full backup and cannot restore records. Share it only in a private conversation or save it in private storage; it is not automatically pushed to GitHub. A reached review date does not itself prove eligibility under a new promotion. Export a fresh copy after changes. This action never changes the full backup receipt or stored account data.

**Schema 2 (v3.8.34):** Adds actual recorded enrollment/offer/requirement dates, explicit product and type confidence, own and effective cooldown clocks with condition state and clearing dates, validated structured qualification amounts/counts/timing, per-requirement checked state and aggregate recorded deposit evidence (no transaction rows), required-account fee and waiver conditions, payout windows and retention review dates. Unconfirmed facts stay null; required amounts are not actual balances or deposits. Legacy/invalid structured rules stay labeled. Every export includes local date, UTC generation time and coverage counts. Settings shows the last export on this device and whether its account projection changed using a SHA-256 receipt stored locally (not in full backups, not transmitted). After 24 hours, the receipt advises refreshing even if records are unchanged. A canceled share does not update it; a download records file creation, not off-device receipt. No raw notes, credentials, transaction history, account numbers or personalized URLs are exported.
