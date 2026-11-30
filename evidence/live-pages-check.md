# Live GitHub Pages check

Date: 1 December 2026. Site: https://driedsandwich.github.io/quasi-id-redactor/ . Browser: headless Chromium 156.0.8078.4 (Playwright Core 1.65.1). Viewports: desktop 1440 × 900 and touch emulation 390 × 844.

| Measurement | Desktop | Mobile |
| --- | ---: | ---: |
| Page opened to **Example ready.**, first visit with an empty cache (includes the model download and the first scan) | 8.99 s | 2.90 s |
| Same, second tab in the same context | 2.40 s | 2.39 s |

- The example scan, review, **Redact** and copy flow completed at both viewports. Console errors: 0. Failed requests (request failures and HTTP 4xx or 5xx): 0. Uncaught page exceptions: 0.
- With default browser settings the clipboard write was refused, and the app opened the select-and-copy box as designed. Tab, Enter and Ctrl+C copied the full redacted text, which matched the expected output. With clipboard permission granted, the copy button wrote the same text.
- The fictional date of birth in the example stayed unmarked after the scan, consistent with the benchmark result that DATE and DOB spans were not fully covered.
