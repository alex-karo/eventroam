# Synthetic source regressions

These fictional cases isolate failures observed in the ten-festival run. They are scenario reproductions, not snapshots of the original pages. They run through research, editor and writer with fixed sources; no live website/search fallback. No depth checks are included.

| Case ID | Expected behavior |
| --- | --- |
| `source-known-offers-blocked-checkout` | Keep the price and sold-out status of the separate Three-concert pass. Exclude the Stay package even though it is on sale. Keep the base price unknown. Preserve uncertainty about the currency and sale status of the `$615.35` pass. |
| `source-accommodation-only` | Keep one clearly labelled package with the price and sale status for the full festival. Clear the base price saved for the package. |
| `source-stale-language-other-programme` | Use current Student dates and booking link; preserve confirmed dates and their confirmed state. Do not borrow archived English prices or prices from the separate International programme. Report the incomplete current booking render. |
| `source-homonym-wrong-saved-website` | Recover the Castlewellan festival from a wrong Australian namesake link. Correct the official website and add the supported address, preserving country and dates. |

Run a model case with `pnpm run catalog:eval --case CASE_ID --repeat 3`. Review saved results in Mastra Experiments.
