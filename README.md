# Quasi-ID Redactor

Review English text for identifying details before sharing it. The app marks names, organizations, locations and combinations of clues. In the benchmark, AI plus rules fully covered 941 of 2,733 annotated spans (34.4%). It covered most person names (378/398, 95.0%), but only about one in five company names (27/128, 21%) and city names (30/125, 24%). It does not find many financial and date details: 22 of the 56 annotated types, including account numbers, IBANs, card security codes, dates of birth and amounts, had no fully covered span. Treat marks as clues and expect details to be missed. **Read the full text yourself before sharing it.** Text and model inference stay in the browser. [Benchmark results](benchmark/metrics.json)

## How to try it

1. Open [Quasi-ID Redactor](https://driedsandwich.github.io/quasi-id-redactor/) in Chrome or Edge on a computer. The first AI scan downloads 109 MB of model weights plus the runtime and tokenizer, so it takes longer than later scans.
2. When **Example ready** appears, click a boxed **1** in the marked document.
3. The review panel shows six linked clues and a five-point score. Click **Redact**, then **Copy redacted text** to copy the example with all six clues replaced by `[REDACTED]`. If the browser blocks clipboard access, the app selects the reviewed text instead; press Ctrl+C (Cmd+C on a Mac).

## Benchmark

Three detector stages were tested on the same 809 synthetic English documents with 2,733 annotated spans. Each stage used the same local Chromium predictions and scoring method. AI mode adds the bundled BERT model to the rules.

| Measure | Mode | Before merging | After merging | After adding Time |
| --- | --- | ---: | ---: | ---: |
| Overall full-span recall | AI + rules | 34.21% | 34.21% | 34.43% |
| Overall full-span recall | Rules only | 28.32% | 28.32% | 28.50% |
| Character false-positive rate | AI + rules | 0.3830% | 0.3830% | 0.4769% |
| Character false-positive rate | Rules only | 0.05129% | 0.05129% | 0.1222% |
| Macro full-span recall | AI + rules | 46.42% | 46.42% | 46.69% |
| Macro full-span recall | Rules only | 32.71% | 32.71% | 32.71% |

Full-span recall counts an annotated span only when every non-whitespace character in it is covered. At the final stage, AI plus rules covered 941/2,733 spans and rules only covered 779/2,733. The character false-positive rate is the share of unannotated non-whitespace characters automatically selected for masking (437/91,639 with AI plus rules and 112/91,639 with rules only). The app applies marks when you confirm them.

Macro recall gives person names, company names and cities equal weight. The app shows the final values, 46.7% macro recall and 34.4% overall full-span recall. [Stage comparison and exact rates](benchmark/comparison.json) · [Detailed final metrics](benchmark/metrics.json)

## Limitations

- The English benchmark draws on the training split and includes extra company, city and job-title examples. The Time rule covers relative English calendar phrases such as **last April**, **next Friday** and **this week**. All 96 spans annotated as DATE lacked full coverage in both modes. Consecutive marks of the same type can merge across horizontal whitespace, so separate phrases may need manual review. [Detailed final metrics](benchmark/metrics.json)
- The context test calls a description **linkable** when its remaining untouched clues exactly match one record in the reference population. AI plus rules and rules only gave identical context results. In each mode, 165/224 descriptions remained linkable, including 112/112 examples with indirect clues. [Context results](benchmark/metrics.json)
- The input accepts up to 50,000 UTF-16 code units and retains the source after a redaction. The copy replaces selected spans with `[REDACTED]`.
- Verification used headless Chromium 156.0.8078.4 at a local Pages-style subpath with desktop and mobile viewports and the single-threaded WebAssembly runtime. On 1 December 2026 the public GitHub Pages site completed the example scan, review, redaction and copy flow in headless Chromium at both sizes with no console errors or failed requests. Physical devices, other browsers and screen readers were outside the tested set. [Browser verification output](evidence/accessibility-verify.txt) · [Live check](evidence/live-pages-check.md)

## Sources and licenses

- **Model.** The model cards list the quantized `Xenova/bert-base-NER` export and its upstream English `dslim/bert-base-NER` model as MIT. The export is pinned to `8e892123e8b7c2c0c2bd1dcb598b7d244c4e53aa`. [Pinned export card](https://huggingface.co/Xenova/bert-base-NER/resolve/8e892123e8b7c2c0c2bd1dcb598b7d244c4e53aa/README.md) · [Upstream model card](https://huggingface.co/dslim/bert-base-NER)
- **Runtime and lexicon.** ONNX Runtime Web 1.31.1 is MIT, Hugging Face Tokenizers 0.2.0 is Apache-2.0, and the word list is derived from Faker 10.6.0 (MIT). [ONNX Runtime](docs/licenses/onnxruntime.txt) · [Third-party notices](docs/licenses/onnxruntime-third-party.txt) · [Tokenizers](docs/licenses/tokenizers.txt) · [Faker](docs/licenses/faker.txt)
- **Benchmark data.** AI4Privacy's PII-Masking-200k uses a custom Free License that allows free use by individuals, companies with up to three people, and nonprofits, among other eligible users. The repository contains aggregate results from that dataset and no dataset rows. The context suite uses the UCI Adult dataset by Barry Becker and Ronny Kohavi (CC BY 4.0) and a synthetic teacher roster. [AI4Privacy data card](https://huggingface.co/datasets/ai4privacy/pii-masking-200k) · [Pinned dataset terms](https://huggingface.co/datasets/ai4privacy/pii-masking-200k/resolve/7c22e6816b8fc24b7781e9f4e22016c698842dd0/LICENSE) · [UCI Adult](https://archive.ics.uci.edu/dataset/2/adult)
- **Test tools.** The tests use Playwright Core (Apache-2.0) and axe-core (MPL-2.0). [Playwright license](https://github.com/microsoft/playwright/blob/main/LICENSE) · [axe-core license](https://github.com/dequelabs/axe-core/blob/develop/LICENSE)

License: [MIT](LICENSE) for the code and text written for this project. The models, datasets, libraries and other third-party material listed above, including copies and images made from them in this repository, keep their own terms.

## Built with AI

This project was built with AI tools. The AI-generated parts are:
- Code, evaluation scripts, browser checks and this README: written by OpenAI Codex (GPT-6.2 Sol) running as a coding agent.
- Planning, the design of the tests against non-AI baselines, and review of the results: Claude (Anthropic) agents.
- Interface mock-ups used to choose the layout and colours: generated with Codex's image tool.
- The project idea was chosen from candidates proposed by several AI models (Claude, GPT, Grok and Gemini) and ranked against the hackathon's published judging criteria.

Pre-existing components are the models, datasets and libraries listed under Sources and licenses. Everything else in this repository was written during AI OpenBuild, starting on 30 November 2026.

## Keyboard and browser verification

Use **Tab** and **Shift+Tab** to move between controls and **Enter** or **Space** to activate them. Opening a mark focuses its details. **Back to mark** returns focus to the document. To redact an unmarked phrase, select it in the input with **Shift+Arrow**, then tab to **Redact selection**. If clipboard permission is unavailable, the app selects the reviewed output for keyboard copying.

The browser test checks the model hash and the keyboard flow, including copying and manual selection. It verifies that requests stay on the local project subpath and that a repeat scan works offline after loading the model. It also simulates a model download failure and checks keyboard recovery with rules only. [Browser test script](scripts/verify.mjs)

The 14 tested text/background pairs had a minimum contrast of 6.97:1. The 12 tested control and focus pairs had a minimum of 3.43:1. Axe found zero WCAG violations in the tested states at both viewports. [Browser verification output](evidence/accessibility-verify.txt) · [WCAG 2.2 text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

- Desktop, 1440×900. [Start](screens/desktop-01-start.png) · [Review](screens/desktop-02-review.png)
- Mobile, 390×844. [Start](screens/mobile-01-start.png) · [Review](screens/mobile-02-review.png)

## Reproduce locally

Run with Node.js 20 or later and open the local app. [Local app](http://127.0.0.1:4173/)

```sh
npm start
```

Run the browser checks. Set `CHROMIUM_EXECUTABLE` if you are using an installed Chromium headless shell.

```sh
npm ci --ignore-scripts
npx playwright-core install --only-shell chromium
npm run verify
```

Run the benchmark with the browser test dependencies and Python 3.11 or later.

```sh
data_dir=$(mktemp -d)
bash scripts/fetch-data.sh "$data_dir"
python3 scripts/prepare-data.py "$data_dir/ai4privacy-english.jsonl" "$data_dir/adult.zip" "$data_dir/fixtures.json"
npm run benchmark -- "$data_dir/fixtures.json" "$data_dir/metrics.json"
```
