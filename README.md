# Quasi-ID Redactor

Review English text for identifying details before sharing it. The app marks names, organizations, locations and combinations of clues. You choose what to redact. The text and model inference stay in the browser.

## Try the example

1. Run `npm start` with Node.js installed and open [the local app](http://127.0.0.1:4173/). The prefilled example scans when it opens.
2. Open a boxed **1** to see the six linked phrases and the five-point score. **Maple House** is one Location mark. **last April** is a Time clue.
3. Choose **Redact**, then **Copy redacted text**. The copy masks both phrases. Use **Find risky details** to scan another document.

## Benchmark

The original and updated detectors were measured on the same 809 synthetic English documents with 2,733 annotated spans. All three stages used the same local Chromium model predictions and the original scorer. The with-AI mode adds the bundled BERT model to the rules.

| Measure | Mode | Before | After merging | After adding Time |
| --- | --- | ---: | ---: | ---: |
| Macro full-span recall | AI + rules | 46.4229% | 46.4229% | 46.6895% |
| Macro full-span recall | Rules only | 32.7082% | 32.7082% | 32.7082% |
| Overall full-span recall | AI + rules | 34.2115% | 34.2115% | 34.4310% |
| Overall full-span recall | Rules only | 28.3205% | 28.3205% | 28.5035% |
| Character false-positive rate | AI + rules | 0.3830% | 0.3830% | 0.4769% |
| Character false-positive rate | Rules only | 0.0513% | 0.0513% | 0.1222% |

Macro recall gives person names, company names and cities equal weight. Full-span recall requires every annotated non-whitespace character to be covered. The character false-positive rate is the share of unannotated non-whitespace characters automatically selected for masking. The browser UI applies selections when you confirm them. The 46.4% printed in the UI is the original benchmark result rounded to one decimal place. [Stage comparison and exact rates](benchmark/comparison.json) · [Detailed final metrics](benchmark/metrics.json)

## Limits

- Review the full text before sharing. The English benchmark draws on the source training split and includes extra company, city and job-title examples. Risk points count distinct nearby clue types. Indirect clues can still reveal someone. In the exact-match context test, linkable descriptions were 165/224 in each mode. Linkable indirect variants were 112/112 in each mode.
- Consecutive marks of the same type can merge across horizontal whitespace, so separate phrases of the same type may need manual review. When BERT splits a location from a building suffix such as **House**, the app treats the phrase as one Location. The Time rule covers relative English calendar phrases such as **last April**, **next Friday** and **this week**. Other date formats and indirect references can be missed.
- The input accepts up to 50,000 UTF-16 code units and retains the source after a redaction. The copy replaces selected spans with `[REDACTED]`. A cold AI scan loads 108,952,255 bytes of model weights from the site, plus the WebAssembly runtime and tokenizer.
- Verification used headless Chromium 156.0.8078.4 at a local Pages-style subpath, with a desktop viewport and a mobile viewport. It used the single-threaded WASM runtime.

## Sources and licenses

- **Model.** The model cards list the quantized `Xenova/bert-base-NER` export and its upstream English `dslim/bert-base-NER` model as MIT. The export is pinned to `8e892123e8b7c2c0c2bd1dcb598b7d244c4e53aa`. [Pinned export card](https://huggingface.co/Xenova/bert-base-NER/resolve/8e892123e8b7c2c0c2bd1dcb598b7d244c4e53aa/README.md) · [Upstream model card](https://huggingface.co/dslim/bert-base-NER)
- **Runtime and lexicon.** ONNX Runtime Web 1.31.1 is MIT, Hugging Face Tokenizers 0.2.0 is Apache-2.0, and the word list is derived from Faker 10.6.0 (MIT). [ONNX Runtime](docs/licenses/onnxruntime.txt) · [Third-party notices](docs/licenses/onnxruntime-third-party.txt) · [Tokenizers](docs/licenses/tokenizers.txt) · [Faker](docs/licenses/faker.txt)
- **Benchmark data.** The synthetic English data comes from AI4Privacy's PII-Masking-200k under its custom Free and Corporate terms. The context suite uses the UCI Adult dataset by Barry Becker and Ronny Kohavi (CC BY 4.0) and a synthetic teacher roster. The repository contains aggregate metrics and scripts. [AI4Privacy data card](https://huggingface.co/datasets/ai4privacy/pii-masking-200k) · [Pinned dataset terms](https://huggingface.co/datasets/ai4privacy/pii-masking-200k/resolve/7c22e6816b8fc24b7781e9f4e22016c698842dd0/LICENSE) · [UCI Adult](https://archive.ics.uci.edu/dataset/2/adult)
- **Test tools.** The tests use Playwright Core (Apache-2.0) and axe-core (MPL-2.0). [Playwright license](https://github.com/microsoft/playwright/blob/main/LICENSE) · [axe-core license](https://github.com/dequelabs/axe-core/blob/develop/LICENSE)

License: to be added

## AI authorship

OpenAI Codex wrote the browser integration, review interface, static server and browser checks in previous rounds. For this release Codex applied the supplied indigo-and-amber palette to the 15 root color tokens, wrote the span-merging and Time rules, and updated the benchmark runner, browser checks and README. The supplied Option A design reference was generated with ImageGen in an earlier round. Named-entity predictions in the app come from the credited BERT model.

## Publish to GitHub Pages

Use this directory as the root of the public `quasi-id-redactor` repository. Push the files with Git and select **Deploy from a branch** and **/docs** in the repository's Pages settings. The site will be at `/<repo name>/`, with no build step. The page, worker, tokenizer, runtime and both model parts load via relative paths within the site. The published assets total 125,049,618 bytes. The larger model part is 67,108,864 bytes and exceeds GitHub's browser-upload limit. [Pages settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [GitHub file limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)

## Keyboard and browser verification

Use **Tab** and **Shift+Tab** to move between controls and **Enter** or **Space** to activate them. Opening a mark focuses its details. **Back to mark** returns focus to the document. To redact an unmarked phrase, select it in the input with **Shift+Arrow**, then tab to **Redact selection**. If clipboard permission is unavailable, the app selects the reviewed output for keyboard copying.

```sh
npm ci --ignore-scripts
npx playwright-core install --only-shell chromium
npm run verify
```

Set `CHROMIUM_EXECUTABLE` to use an installed headless shell. The test serves `/quasi-id-redactor/` locally. It checks the original model hash and the keyboard flow, including copy and manual selection. It also checks that requests stay on the project subpath, verifies a warmed offline scan, and simulates a model download failure and keyboard recovery with rules only.

The 14 tested text/background pairs had a minimum contrast of 6.97:1. The 12 tested control and focus pairs had a minimum of 3.43:1. Axe found zero WCAG violations in the tested states at both viewports. [WCAG 2.2 text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

- Desktop, 1440×900. [Start](screens/desktop-01-start.png) · [Review](screens/desktop-02-review.png)
- Mobile, 390×844. [Start](screens/mobile-01-start.png) · [Review](screens/mobile-02-review.png)

## Reproduce the final benchmark

With the test dependencies, Chromium and Python 3.11 or later installed, use a temporary directory for the pinned data and prepared fixtures. The benchmark holds the browser offline after the initial local model load.

```sh
data_dir=$(mktemp -d)
bash scripts/fetch-data.sh "$data_dir"
python3 scripts/prepare-data.py "$data_dir/ai4privacy-english.jsonl" "$data_dir/adult.zip" "$data_dir/fixtures.json"
npm run benchmark -- "$data_dir/fixtures.json" "$data_dir/metrics.json"
```
