# AtlasAssist

AtlasAssist est un assistant de support informatique. Un employé pose sa question en français, en anglais, en arabe ou en darija ; l'assistant cherche dans les documents du support et répond en citant le fichier et la page. Si le problème persiste, il prépare un ticket que l'employé relit avant de le créer.

Les documents, la recherche et les modèles restent sur votre machine.

> AtlasAssist est une adaptation de [DDRAG](https://github.com/drZania/ddrag), créé par Dino Rey Barliso et publié sous [licence MIT](LICENSE). Le README d'origine est conservé dans [docs/DDRAG_README.md](docs/DDRAG_README.md).

## Ce que fait l'application

- **Réponses sourcées** : nom du document, pages et extrait pour chaque source citée. Une réponse sans source est signalée.
- **Quatre langues** : la réponse suit la langue de la question. Le darija en lettres latines reçoit une réponse en français, le darija en lettres arabes une réponse en arabe.
- **Refus** : si les documents ne parlent pas du sujet, l'assistant le dit.
- **Base partagée** : les techniciens partagent des documents avec tous les employés. Les autres documents restent privés.
- **Tickets relus par un humain** : le brouillon n'est visible que par son auteur. Le support ne voit le ticket qu'après confirmation.

## Installation

Il faut [Git](https://git-scm.com), [Docker Desktop](https://www.docker.com/products/docker-desktop/) et [Ollama](https://ollama.com). La configuration conseillée a été testée avec une carte graphique de 4 Go.

**1. Récupérer le projet et créer la configuration**

```powershell
cd atlasassist
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Dans `.env`, remplacez `JWT_SECRET` par une longue valeur aléatoire et changez `POSTGRES_PASSWORD` avant le premier démarrage. Ne publiez jamais ce fichier.

**2. Préparer les modèles**

```powershell
ollama pull qwen3-embedding:0.6b
ollama pull qwen3:4b-instruct
ollama create atlas-chat -f ollama/atlas-chat.Modelfile
ollama create atlas-embed -f ollama/atlas-embed.Modelfile
ollama create atlas-embed-gpu -f ollama/atlas-embed-gpu.Modelfile
```

Puis, dans `.env` :

```text
GENERATION_MODEL=atlas-chat
EMBEDDING_MODEL=atlas-embed
DOCUMENT_EMBEDDING_MODEL=atlas-embed-gpu
```

Sans carte graphique, gardez les valeurs d'origine de `.env.example` et téléchargez `qwen2.5:1.5b` : les réponses seront moins bonnes ([résultats](evaluation/reports/atlasassist_v1/README.md)).

**3. Démarrer**

```powershell
docker compose up -d --build --wait
```

Ouvrez <http://localhost:8080> et créez un compte.

**4. Nommer un technicien**

Tout nouveau compte est un compte employé. Pour qu'une personne puisse partager des documents et voir les tickets :

```powershell
docker compose exec backend python -m app.set_role adresse@example.com technician
```

**Arrêter** : `docker compose down`. Vos données sont conservées. N'ajoutez pas `-v`, qui les efface.

## Problèmes fréquents

| Symptôme | Cause probable |
| --- | --- |
| « Le modèle … ne répond pas » | Ollama n'est pas démarré, ou le modèle n'a pas été créé (étape 2) |
| La première réponse est lente | Ollama charge le modèle en mémoire |
| Un document est en « Échec » | Le PDF est un scan : la reconnaissance de texte n'est pas prise en charge |
| « Ce document est déjà dans votre bibliothèque » après un échec | Supprimez le document en échec, puis importez-le de nouveau |

## Limites connues

- Le modèle peut se tromper, y compris sur un chiffre. Vérifiez la source avant d'agir.
- Chaque question est traitée seule : l'assistant ne tient pas compte des messages précédents.
- Les tickets restent dans AtlasAssist ; aucun outil externe (GLPI, Jira) n'est connecté.
- Le masquage des mots de passe dans les tickets reconnaît les formulations courantes, pas toutes.
- Pendant l'import d'un document, les réponses sont nettement plus lentes, car les deux modèles se partagent la carte graphique.
- Les ports sont ouverts sans HTTPS. Ne placez pas l'application sur un réseau public en l'état.

## Pour aller plus loin

- [Résultats de l'évaluation](evaluation/reports/atlasassist_v1/README.md)
- [Guide de développement](docs/DEVELOPMENT.md) et [architecture](docs/ARCHITECTURE.md) (en anglais)
