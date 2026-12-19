# Performance test (NFR-8, NFR-9)

| Requirement | RAD | Limit |
|---|---|---|
| NFR-8 | Search results for a library of up to 10,000 copies | within 1 second |
| NFR-9 | The application is ready for use after start | within 5 seconds |

## Method

The test is the Playwright spec [`client/e2e/perf.spec.ts`](../client/e2e/perf.spec.ts). It is optional because building
the library takes one or two minutes:

```
pnpm start                                    # production mode on http://localhost:8080 (or pnpm dev on :5173)
cd client
PLMS_PERF=1 PLMS_BASE_URL=http://localhost:8080 npx playwright test e2e/perf.spec.ts
```

1. A new account is created. Through the sync interface (`/api/sync/push`, in batches of 500 commands, the server's
   limit per request) it receives **5,000 items with two copies each = 10,000 copies**: 4,000 books and 1,000 DVDs,
   8 genres, 400 authors, 50 tags.
2. **First download:** the browser opens the catalog; measured until all 5,000 items (10,000 copies) are in the
   device's local database (IndexedDB) and listed. This happens once per device.
3. **Search (NFR-8):** five searches in the catalog search box – an author (`Author 17`), a word that matches nothing
   (`herbert`), a tag (`batch-3`), a DVD title (`film 49`) and a genre (`fantasy`); measured from typing the query until
   the result count *"N of 5000 items"* is shown. The test fails if one search takes 1 second or more.
4. **Start (NFR-9):** with the library on the device, the dashboard is opened anew and measured until it shows the
   counts; then the catalog, until it lists all items. The test fails at 5 seconds.

Searching runs on the device (local-first design of the roadmap), so the network is not part of the search
time. The results are written to `client/e2e/.results/perf.json`.

## Results

Run on 12.11.2026 against the production build (`pnpm start`), Windows 11, Intel Core i5-11400H, 16 GB RAM, headless
Chromium. *Phone* is the Playwright Pixel 7 profile (screen size and touch, same processor).

| Measurement | Desktop | Phone | Limit |
|---|---|---|---|
| Search, slowest of 5 | **154 ms** | **168 ms** | 1,000 ms (NFR-8) |
| Start → dashboard ready | **383 ms** | **390 ms** | 5,000 ms (NFR-9) |
| Start → catalog with all items | **551 ms** | **578 ms** | 5,000 ms (NFR-9) |
| First download of 10,000 copies to a new device | 3.8 s | 3.3 s | – |
| Building the library on the server (10,000 commands) | 111 s | 87 s | – |

Both requirements are met with a wide margin. The first download is a one-time cost per device; afterwards the device
only receives the changes.

## Notes

- A real phone has a slower processor than the test computer. The margin (search about 6× below the limit) leaves room
  for that; the user's own check on a phone is part of the step-16 test guide.
- The command `pnpm demo --bulk 5000` creates the same amount of data in the demo account for a manual check.
