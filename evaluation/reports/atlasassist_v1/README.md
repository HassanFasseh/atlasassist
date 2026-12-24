# AtlasAssist v1 results

One run per configuration on the frozen 28-question benchmark, 24 December 2026, on an RTX 3050 Laptop GPU (4 GB). Retrieval is identical in the three runs: Hit@5 0.79, MRR@10 0.60.

| | DDRAG prompt, qwen2.5:1.5b | AtlasAssist prompt, qwen2.5:1.5b | AtlasAssist prompt, qwen3:4b-instruct |
| --- | ---: | ---: | ---: |
| Answer in the expected language | 0.75 | 0.96 | 1.00 |
| Answers with a citation | 0.33 | 0.71 | 0.88 |
| Answers citing the expected passage | 0.21 | 0.42 | 0.79 |
| Unanswerable questions refused (4) | 0.50 | 1.00 | 1.00 |
| Answerable questions refused | 0.08 | 0.08 | 0.12 |
| Median answer time | 1.26 s | 0.99 s | 3.00 s |

The last two columns also use temperature 0, a 700-token limit, and a 0.6 relevance limit. The first column uses Ollama's default sampling, so it varies between runs.

## Limits

- The prompt was adjusted after reading answers to these same questions, so the scores are optimistic.
- The refusal wording rule was widened after the first run; the first column is rescored with it, while its JSON file keeps the original values.
- The set is small: one question changes an overall rate by about 4 points and a Darija rate by about 17.
- Correctness and faithfulness were not graded systematically.
- With qwen3:4b-instruct, the three refused answerable questions are ones whose passage was not retrieved. Darija retrieval (Hit@5 0.50) is the main remaining weakness.
