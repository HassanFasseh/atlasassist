# AtlasAssist

Assistant de support informatique multilingue basé sur le RAG (*Retrieval-Augmented Generation*).

- **Module :** NLP, EMSI, 5e année IA et Data, 2026-2027
- **Équipe :** Hassan Fasseh et Nada Sadraoui

## 1. Présentation du projet

Un modèle de langage ne connaît pas les procédures d'une entreprise et peut inventer une réponse. AtlasAssist cherche d'abord les bons passages dans les documents fournis, puis rédige sa réponse à partir d'eux.

- **Réponses sourcées** : le fichier et l'extrait utilisés, avec la page pour les PDF.
- **Plusieurs langues** : questions en français, en anglais, en arabe et en darija.
- **Refus** : si les documents ne contiennent pas la réponse, l'assistant est conçu pour le dire plutôt qu'inventer.
- **Tickets** : l'utilisateur peut préparer une demande au support, créée seulement après sa confirmation.
- **Exécution locale** : les documents et les questions ne sont envoyés à aucun service d'IA externe.

### Fonctionnement

![Pipeline d'AtlasAssist](docs/pipeline.png)

1. **Import** : le texte est extrait, découpé en passages d'environ 1 000 caractères, puis transformé en vecteurs stockés dans PostgreSQL.
2. **Recherche** : la question devient aussi un vecteur, et les cinq passages les plus proches sont retenus. Une question en darija est également traduite en français.
3. **Filtre** : si même le meilleur passage est trop éloigné, l'assistant refuse de répondre.
4. **Réponse** : le modèle rédige à partir de ces passages et cite ses sources.

L'utilisateur peut aussi préparer un ticket à partir de la conversation. Rien n'est créé sans sa confirmation.

### Résultats

Mesures sur 28 questions, dont 4 hors sujet :

| Mesure | Projet de départ | AtlasAssist |
| --- | ---: | ---: |
| Réponse dans la bonne langue | 75 % | 100 % |
| Réponse citant le passage attendu | 21 % | 92 % |
| Questions hors sujet refusées | 2 sur 4 | 4 sur 4 |
| Temps de réponse médian | 1,26 s | 3,90 s |

Le jeu de questions est petit et a servi à ajuster les consignes : ces scores sont optimistes. Méthode et limites : [rapport d'évaluation](evaluation/reports/atlasassist_v1/README.md).

## 2. Vidéo de présentation et de démonstration

**Lien :** [à compléter : lien Google Drive]

La vidéo montre l'application et l'explication de chaque membre sur son travail.

## 3. Technologies et frameworks utilisés

| Domaine | Technologies | Utilisation |
| --- | --- | --- |
| Langages | Python 3.13, TypeScript, SQL | Serveur, interface, base de données |
| Modèle de langage | Qwen3 4B Instruct | Rédaction des réponses, traduction du darija |
| Modèle d'embedding | Qwen3-Embedding 0.6B | Représentation du sens des textes (1 024 dimensions) |
| Exécution des modèles | Ollama | Modèles exécutés localement |
| Base de données | PostgreSQL 16, pgvector | Stockage et recherche par similarité cosinus |
| Serveur | FastAPI, Uvicorn, Pydantic | API REST et validation des données |
| Accès aux données | SQLAlchemy, Alembic, Psycopg | Modèles de données et migrations |
| Lecture des documents | pypdf, python-docx | Extraction du texte et des pages |
| Sécurité | PyJWT, Argon2 | Connexion et protection des mots de passe |
| Interface | React, Vite, Chakra UI | Application web |
| Déploiement | Docker Compose, Nginx | Lancement du site, du serveur et de la base |
| Qualité | Pytest, ESLint, Git | Tests, vérification du code, versions |

**Techniques de NLP :** découpage en passages avec chevauchement, embeddings multilingues, recherche sémantique, seuil de pertinence, détection de la langue par règles, traduction du darija avant la recherche, génération à partir des passages trouvés, contrôle des citations.

## 4. Répartition des rôles et des responsabilités

| Membre | Rôle | Tâches et composants |
| --- | --- | --- |
| **Hassan Fasseh** | RAG et serveur | Import et découpage des documents, embeddings et recherche avec pgvector, seuil de pertinence, citations, base partagée, Docker |
| **Nada Sadraoui** | NLP multilingue, évaluation et interface | Détection de la langue, traitement du darija, consignes du modèle, questions de test et analyse des résultats, interface web, tickets |
| **Les deux** | Travail commun | Choix du sujet, tests de l'application, documentation, vidéo |

## 5. Installation et utilisation

Il faut [Docker Desktop](https://www.docker.com/products/docker-desktop/) et [Ollama](https://ollama.com). La configuration ci-dessous a été testée avec une carte graphique de 4 Go. Lancez les commandes depuis ce dossier.

**1. Créer la configuration**

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Dans `.env`, remplacez `JWT_SECRET` par une longue valeur aléatoire, changez `POSTGRES_PASSWORD` avant le premier démarrage, et choisissez les modèles :

```text
GENERATION_MODEL=atlas-chat
EMBEDDING_MODEL=atlas-embed
DOCUMENT_EMBEDDING_MODEL=atlas-embed-gpu
```

Le fichier `.env` contient des secrets : ne le partagez pas.

**2. Préparer les modèles**

```powershell
ollama pull qwen3-embedding:0.6b
ollama pull qwen3:4b-instruct
ollama create atlas-chat -f ollama/atlas-chat.Modelfile
ollama create atlas-embed -f ollama/atlas-embed.Modelfile
ollama create atlas-embed-gpu -f ollama/atlas-embed-gpu.Modelfile
```

**3. Démarrer**

```powershell
docker compose up -d --build --wait
```

Ouvrez <http://localhost:8080>, créez un compte, importez un document (PDF, DOCX, TXT ou Markdown) et posez une question.

**Arrêter** : `docker compose stop`. Les données sont conservées. N'utilisez pas `docker compose down -v`, qui les efface.

### Partager des documents (facultatif)

Tout nouveau compte est un compte employé, dont les documents restent privés. Un technicien peut partager des documents avec tous et voir les tickets confirmés :

```powershell
docker compose exec backend python -m app.set_role adresse@example.com technician
```

### Problèmes fréquents

| Symptôme | Cause probable |
| --- | --- |
| « Le modèle … ne répond pas » | Ollama n'est pas démarré, ou l'étape 2 n'a pas été faite |
| La première réponse est lente | Ollama charge le modèle en mémoire |
| Un document est en « Échec » | Le PDF est peut-être un scan, sans texte lisible |

## 6. Limites

- Le modèle peut se tromper, y compris sur un chiffre : vérifiez la source avant d'agir.
- Chaque question est traitée seule, sans tenir compte des précédentes.
- Les PDF scannés ne sont pas lus.
- Les tickets restent dans l'application, sans lien avec un outil externe.
- Le masquage des mots de passe dans les tickets ne reconnaît que les formulations courantes.
- Il n'y a pas de HTTPS : l'application est prévue pour un usage local.

## 7. Organisation du projet

| Dossier | Contenu |
| --- | --- |
| `app/` | Serveur et pipeline RAG |
| `frontend/` | Interface web |
| `migrations/` | Structure de la base de données |
| `ollama/` | Réglages des modèles |
| `evaluation/` | Benchmark et résultats |
| `tests/` | Tests du serveur |
| `docs/` | [Architecture](docs/ARCHITECTURE.md) et [guide de développement](docs/DEVELOPMENT.md), en anglais |

## 8. Nos contributions

- Réponses multilingues et recherche en darija
- Citations avec le fichier, la page et l'extrait
- Seuil de pertinence contre les réponses hors sujet
- Base documentaire partagée et tickets validés par l'utilisateur
- Interface en français
- Benchmark multilingue de 28 questions

