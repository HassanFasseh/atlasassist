# Évaluation d'AtlasAssist

AtlasAssist répond correctement à 19 questions sur 24 et refuse les 4 questions hors sujet. Quatre réponses ont un défaut et une question reçoit un refus à tort.

Mesures du 24 décembre 2026, sur un ordinateur portable avec une carte RTX 3050 de 4 Go. Un seul passage par configuration, sur un benchmark gelé de [28 questions](../../benchmarks/atlasassist_v1.jsonl) : 7 en français, 6 en anglais, 5 en arabe, 6 en darija, et 4 hors sujet (une par langue). Les documents sont quatre PDF publics (ANSSI, NIST, manuel Ubuntu, guide de cybersécurité du NDI en arabe).

## Résultats

| | 1. DDRAG d'origine, qwen2.5:1.5b | 2. Consigne AtlasAssist, qwen2.5:1.5b | 3. Consigne AtlasAssist, qwen3:4b | 4. Version finale : 3 + traduction du darija |
| --- | ---: | ---: | ---: | ---: |
| Réponse dans la bonne langue | 0,75 | 0,96 | 1,00 | **1,00** |
| Réponse avec au moins une citation | 0,33 | 0,71 | 0,88 | **0,96** |
| Réponse citant le passage attendu | 0,21 | 0,42 | 0,79 | **0,92** |
| Questions hors sujet refusées (4) | 0,50 | 1,00 | 1,00 | **1,00** |
| Questions valides refusées à tort | 0,08 | 0,08 | 0,12 | **0,04** |
| Temps de réponse médian | 1,26 s | 0,99 s | 3,00 s | **3,90 s** |

Recherche seule, avec la question d'origine : Hit@5 0,79, Recall@5 0,77, MRR@10 0,60. Ces valeurs sont les mêmes partout, car elles ne tiennent pas compte de la traduction du darija.

La règle qui reconnaît le passage attendu a été corrigée avant la mesure 4 : elle ignorait les passages trouvés grâce à la traduction. Pour les mesures 1 à 3, elle pouvait aussi manquer un passage situé au-delà des dix premiers résultats, donc l'écart sur cette ligne est peut-être un peu surestimé.

## Exactitude et fidélité

Les 24 réponses attendues de la version finale ont été relues une par une. Les affirmations douteuses ont été comparées au texte des PDF.

| Verdict | Nombre | Questions |
| --- | ---: | --- |
| Correcte et fidèle aux sources | 19 | |
| Étape mal traduite : « attendez qu'Ubuntu s'arrête de démarrer » au lieu de « attendez qu'Ubuntu démarre » | 2 | AA-06, AA-19 |
| Contenu juste, mais une citation renvoie à une source inexistante | 1 | AA-05 |
| Deux idées de la source reliées à tort | 1 | AA-12 |
| Refus alors que la réponse existe | 1 | AA-13 |

Cette relecture a été faite par une IA (Claude), qui a aussi développé la version finale. Elle n'est ni indépendante ni à l'aveugle : une relecture humaine reste nécessaire.

En dehors du benchmark, un essai en arabe a donné « erreur 800 » alors que le document disait « erreur 809 ».

## Darija

La recherche comprenait mal le darija. Le modèle traduit donc la question en français, et la recherche utilise les deux versions. La réponse est toujours rédigée à partir de la question d'origine, car la traduction se trompe parfois.

Le choix a été fait sur 15 nouvelles questions, distinctes du benchmark :

| Recherche | Bon passage dans les 5 premiers | Bloquées par le seuil de pertinence |
| --- | ---: | ---: |
| Question d'origine | 9 sur 15 | 3 |
| Traduction seule | 13 sur 15 | 2 |
| Les deux (retenu) | 13 sur 15 | 1 |

La traduction ajoute 0,26 s (médiane) à la recherche.

## Limites

- Le jeu est petit : une question change un taux global d'environ 4 points, et un taux en darija d'environ 17.
- Les consignes ont été ajustées après lecture de réponses à ces mêmes questions. Les scores sont donc optimistes.
- La configuration 1 utilise les réglages d'origine d'Ollama ; ses résultats varient d'un passage à l'autre. Les autres utilisent une température de 0, une limite de 700 jetons et un seuil de distance de 0,6.
- Une question posée pendant l'import d'un document a pris 30 s, car les deux modèles se partagent la carte graphique.

## Refaire la mesure

Les PDF ne sont pas dans le dépôt. Une fois l'application démarrée et les PDF réunis dans un dossier, définissez `ATLAS_EVAL_EMAIL` et `ATLAS_EVAL_PASSWORD`, puis lancez :

```bash
python -m evaluation.atlasassist_benchmark --corpus CHEMIN_DES_PDF --output resultat.json
```

Les fichiers JSON de ce dossier contiennent toutes les questions, réponses et mesures.
