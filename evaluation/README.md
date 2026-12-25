# Evaluation

This directory holds the AtlasAssist benchmark and the generic evaluation framework it was built on. Start with the [results](reports/atlasassist_v1/README.md) (in French).

| Path | Content |
| --- | --- |
| `atlasassist_benchmark.py` | Runs the multilingual benchmark against a running application |
| `benchmarks/atlasassist_v1.jsonl` | The frozen questions |
| `reports/atlasassist_v1/` | Results and raw answers for the four measured configurations |
| `metrics.py`, `runner.py`, `validation.py`, `human_review.py`, `schemas.py` | Generic framework: metrics, guarded runner, input validation, blinded review |
| `tests/` | Framework tests; those needing the framework's original private corpus are skipped |

## AtlasAssist multilingual benchmark

`benchmarks/atlasassist_v1.jsonl` is a frozen set of 28 questions in French, English, Arabic, and Moroccan Darija, 4 of which the corpus cannot answer. Its SHA-256 is checked on load. Each answerable question points to a page and an exact passage; a chunk counts as evidence when it contains that passage.

The corpus is not stored in this repository. Place these files, all freely reusable, in one directory:

| File | Document | Licence |
| --- | --- | --- |
| `anssi_mfa_fr.pdf` | ANSSI, Recommandations relatives à l'authentification multifacteur et aux mots de passe, v2.0 | Licence Ouverte 2.0 |
| `nist_800_46r2_en.pdf` | NIST SP 800-46 Rev. 2 | Not subject to copyright in the United States |
| `ubuntu_1404_en.pdf` | Getting Started with Ubuntu 14.04 | CC BY-SA 3.0 |
| `ndi_handbook_ar.pdf` | NDI Cybersecurity Handbook for Civil Society Organizations (Arabic) | CC BY-SA 4.0 |

The Arabic file exceeds the default 10 MB upload limit; set `MAX_UPLOAD_SIZE_BYTES=20971520`. With the backend running and the `dev` dependencies installed, set `ATLAS_EVAL_EMAIL` and `ATLAS_EVAL_PASSWORD` for a dedicated account, then run:

```bash
python -m evaluation.atlasassist_benchmark --corpus PATH --output result.json
```

The metrics are automatic. In particular, "cites evidence" checks that a cited chunk contains the expected passage, not that every claim is correct, and refusals are recognized by wording.
