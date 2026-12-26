# Trip expenses

A phone app for work trips. Tap the microphone, say what you spent, and get an expense report in US dollars.

> "Took XYZ company out to dinner, spent 45 pounds" → £45.00, client meal, client: XYZ company, $57.62

## What it does

- **Voice entry.** Picks out the amount, currency, category, client, place, date and how it was paid. Shows it for a quick check before saving.
- **Several at once.** "Taxi 20 pounds and lunch 15 pounds" makes two expenses.
- **Natural phrasing.** "Yesterday", "on the 5th", "two nights at 150 a night", "plus 10 pounds tip", "45, no sorry, 54 pounds", "on the company card".
- **Dollars.** Uses the market rate for the day the money was spent. You can enter the exact dollars from the card statement instead.
- **Trips.** Each trip has its own currency, so "pounds" means Egyptian pounds on a Cairo trip.
- **Your own cards.** Add cards by nickname, personal or company, and say "on my Amex". Reports total each card.
- **Receipts.** Attach a photo; it goes into the PDF.
- **Reports.** PDF or CSV spreadsheet, with totals by category, currency and client, and what is owed back versus on the company card.
- **Works offline.** Type expenses with no signal; they get an estimated rate that is corrected later. Voice usually needs a signal.

## Putting it on a phone

The microphone only works on a secure (https) address. With GitHub Pages: **Settings → Pages → Deploy from a branch → `main`, `/ (root)`**. Then open the address on the phone:

- **iPhone (Safari):** Share → Add to Home Screen. Do this before adding expenses, because the Home Screen app keeps separate records from Safari.
- **Android (Chrome):** tap Install when offered, or menu → Add to Home screen.

## Good to know

- Records and receipts are stored only on the phone. Losing the phone or clearing browser data loses them, so use **Save a backup** (tap the trip name).
- Speech is turned into text by the phone's own service (Apple or Google). Only the date is sent to the exchange rate service, never the expenses.
- Rates are daily, not minute by minute. The app checks for the newest whenever it is opened online, shows the date of the rate, marks anything more than 3 days old as an estimate (≈), and updates an expense if its own day's rate is published later.
- Rates are published by [exchange-api](https://github.com/fawazahmed0/exchange-api), with history from March 2024. Card companies add their own margin, so a statement can differ slightly.
- 152 currencies are supported. If a spoken currency is not recognised, the check screen says so.
- Voice understands English. The PDF supports Western European letters only; the CSV supports all.

## Development

Plain JavaScript with no build step.

```
npm start             # http://localhost:8080
npm test              # sentence parser, totals, CSV
npm run test:browser  # full run in Chromium, needs Playwright
npm run stamp         # after ANY change to app files, so phones pick up the update
```

`js/parse.js` understands sentences; add new phrasings to `tests/parse.test.js`. PDF libraries in `vendor/` are jsPDF 4.2.1 and jsPDF-AutoTable 5.0.9 (MIT).
