# AtlasAssist Architecture

This document describes the architecture of AtlasAssist, a full-stack application for uploading documents and querying their contents through retrieval-augmented generation with a locally hosted LLM.

The system is designed around a clear separation between document processing, vector retrieval, grounded generation, persistent chat, and the user interface.

---

## 1. System Overview

AtlasAssist follows a Retrieval-Augmented Generation (RAG) architecture:

```text
                         ┌──────────────────────┐
                         │      React UI        │
                         │   Vite + TypeScript  │
                         └──────────┬───────────┘
                                    │
                              HTTP / REST
                                    │
                         ┌──────────▼───────────┐
                         │       FastAPI        │
                         │       Backend        │
                         └──────────┬───────────┘
                                    │
              ┌─────────────────────┼─────────────────────┐
              │                     │                     │
              ▼                     ▼                     ▼
       Authentication        Document Pipeline        Chat System
              │                     │                     │
              │                     ▼                     │
              │              Text Extraction              │
              │                     │                     │
              │                     ▼                     │
              │                 Chunking                  │
              │                     │                     │
              │                     ▼                     │
              │                Embeddings                 │
              │                     │                     │
              │                     ▼                     │
              │             PostgreSQL + pgvector         │
              │                     │                     │
              │                     ▼                     │
              │                 Retrieval                 │
              │                     │                     │
              │                     ▼                     │
              │            Grounded Generation            │
              │                     │                     │
              └─────────────────────┼─────────────────────┘
                                    │
                                    ▼
                              Ollama / LLM
```

The backend remains the authority for authentication, ownership, document processing, retrieval, generation, and chat persistence. The React frontend acts as a client of the existing API rather than duplicating backend business logic.

---

## 2. Core Technology Stack

| Layer               | Technology                | Responsibility                                  |
| ------------------- | ------------------------- | ----------------------------------------------- |
| Frontend            | React + TypeScript + Vite | User interface and API interaction              |
| UI                  | Chakra UI                 | Components, layout, responsive styling, theming |
| Backend             | Python + FastAPI          | REST API and application orchestration          |
| Database            | PostgreSQL                | Relational persistence                          |
| Vector Search       | pgvector                  | Embedding storage and similarity search         |
| ORM                 | SQLAlchemy                | Database access and model mapping               |
| Migrations          | Alembic                   | Database schema lifecycle                       |
| Document Processing | pypdf, python-docx        | PDF and DOCX text extraction                    |
| Embeddings          | Ollama                    | Local embedding generation                      |
| LLM                 | Ollama                    | Local language-model inference                  |
| Authentication      | JWT + Argon2id            | User authentication and password protection     |
| Runtime             | Docker Compose            | Reproducible backend/database environment       |

---

# 3. Application Layers

AtlasAssist is divided into several logical layers.

```text
┌───────────────────────────────────────────────┐
│                  React Frontend               │
└───────────────────────┬───────────────────────┘
                        │
                        ▼
┌───────────────────────────────────────────────┐
│                 FastAPI Routes                │
│      Authentication · Documents · Chat        │
└───────────────────────┬───────────────────────┘
                        │
                        ▼
┌───────────────────────────────────────────────┐
│                Application Logic              │
│ Extraction · Chunking · Retrieval · Answering │
└───────────────────────┬───────────────────────┘
                        │
              ┌─────────┴─────────┐
              ▼                   ▼
┌─────────────────────┐  ┌─────────────────────┐
│     PostgreSQL      │  │       Ollama        │
│   + pgvector        │  │ Embeddings + LLM    │
└─────────────────────┘  └─────────────────────┘
```

The application separates external API concerns from the core processing components. This keeps individual responsibilities explicit and makes the RAG pipeline easier to test and maintain.

---

# 4. Authentication and User Ownership

Authentication establishes the ownership boundary used throughout the application.

### Authentication flow

```text
Register
   ↓
Password hashing (Argon2id)
   ↓
User stored in PostgreSQL
   ↓
Login
   ↓
JWT access token
   ↓
Authenticated API requests
   ↓
Current user resolved by backend
```

AtlasAssist uses bearer JWTs for authenticated API access.

Passwords are never stored in plaintext. Password hashes are generated using Argon2id, while JWT configuration is provided through environment-backed settings.

The authenticated user is the authoritative ownership source. Client requests do not provide a user ID to determine ownership.

### Ownership model

```text
User
 ├── Documents
 │    └── Chunks
 │
 └── Chat Sessions
      ├── Messages
      └── Queries
           └── Query Sources
```

This ownership model is enforced at the API and database levels.

For example:

* document queries return the authenticated user's documents and the shared ones
* retrieval only considers chunks from those same documents
* chat sessions are user-scoped
* messages are accessed through owned sessions
* query sources belong to queries within owned sessions

This prevents users from using resource identifiers to access another user's private data.

### Roles and shared documents

Every account has a role, `employee` (the default at registration) or `technician`. Registration never accepts a role; an administrator assigns it from the backend:

```bash
docker compose exec backend python -m app.set_role EMAIL technician
```

Technicians may upload a document with `shared=true`. Everyone can then read it and retrieve its content. Technicians can delete any shared document; private documents stay visible to their owner only.

---

# 5. Document Ingestion Pipeline

The document pipeline transforms an uploaded file into searchable vector representations.

```text
Upload
  ↓
File Validation
  ↓
SHA-256 Duplicate Check
  ↓
Secure Local Storage
  ↓
Text Extraction
  ↓
Text Normalization
  ↓
Chunking
  ↓
Embedding Generation
  ↓
PostgreSQL + pgvector
```

AtlasAssist currently accepts:

* PDF
* Plain text
* Markdown
* DOCX

Uploaded files are subject to size and MIME-type validation.

Physical storage filenames are generated by the application rather than trusting client-provided filenames. Original filenames are retained as metadata.

A SHA-256 digest is calculated from uploaded content and used for duplicate detection within the user's document scope.

---

# 6. Text Extraction

Text extraction is performed synchronously as part of document processing.

The extraction layer dispatches according to the uploaded MIME type:

```text
PDF
 └── pypdf

DOCX
 └── python-docx

TXT / Markdown
 └── UTF-8 decoding
```

Extracted text is normalized and stored with the document record.

The document processing lifecycle uses explicit states:

```text
uploaded
    ↓
processing
    ↓
ready
```

or, when processing fails:

```text
processing
    ↓
failed
```

A PDF without any extractable text, such as a scan, is marked `failed`.

Extraction errors are represented using controlled, safe error messages rather than exposing parser tracebacks or filesystem information.

---

# 7. Chunking

Ready documents are divided into deterministic text chunks before embedding.

The current chunking strategy uses fixed character windows:

```text
Document Text
      │
      ▼
┌───────────────┐
│    Chunk 0    │
└───────────────┘
       overlap
     ┌───────────────┐
     │    Chunk 1    │
     └───────────────┘
            overlap
          ┌───────────────┐
          │    Chunk 2    │
          └───────────────┘
```

Default configuration:

| Setting          |               Value |
| ---------------- | ------------------: |
| Chunk size       |     1000 characters |
| Chunk overlap    |      200 characters |
| Chunking version | `ddrag-chunking-v1` |

Each chunk stores:

* source document ID
* chunk order
* chunk text
* chunking configuration
* chunking version
* creation timestamp

The `(document_id, chunk_order)` relationship is unique, providing deterministic chunk ordering.

Chunks inherit ownership through their parent document:

```text
User → Document → Chunk
```

There is no separate user ownership field on the chunk itself.

---

# 8. Embedding Generation

Each persisted chunk is converted into a vector embedding using a locally hosted Ollama embedding model.

```text
Chunk Text
    ↓
Ollama Embedding API
    ↓
Embedding Vector
    ↓
PostgreSQL pgvector
```

AtlasAssist uses a fixed 1024-dimensional embedding representation.

Embedding configuration is environment-based so the model and Ollama endpoint can be changed without modifying application code.

The embedding layer validates generated vectors before persistence, including:

* vector structure
* numeric values
* expected dimensionality
* finite values

Embedding failures cause document processing to fail safely rather than silently storing incomplete vector data.

---

# 9. Vector Storage

Embeddings are stored directly in PostgreSQL using the `pgvector` extension.

The relevant relationship is:

```text
Document
   │
   └── Chunk
        ├── chunk_text
        └── embedding VECTOR(1024)
```

PostgreSQL therefore acts as both the relational database and vector store.

This avoids introducing a separate vector database for the current system and keeps document metadata, ownership information, chunks, and embeddings within the same persistence layer.

---

# 10. Retrieval

AtlasAssist performs semantic retrieval using PostgreSQL pgvector cosine distance.

The current retrieval configuration uses `qwen3-embedding:0.6b` with 1024-dimensional vectors, 1000-character chunks with 200-character overlap, and a top-K of 5 over owned and shared documents. These are runtime architecture defaults, not claims that the embedding, chunking, or top-K values are optimal.

The retrieval flow is:

```text
User Question
      ↓
Query Embedding
      ↓
1024-dimensional Vector
      ↓
pgvector Cosine Similarity Search
      ↓
Owned and Shared Chunks
      ↓
Top-K Results
```

The default retrieval count is:

```text
top_k = 5
```

The API allows a bounded request-level `top_k` value.

Retrieval is always scoped to the authenticated user's documents and the shared ones:

```sql
WHERE document.user_id = authenticated_user_id OR document.is_shared
```

Chunks without embeddings are excluded from vector search.

Results are ordered by cosine distance, with chunk ID used as a deterministic tie-breaker.

Retrieval always returns up to the requested top-K nearest chunks. When `RETRIEVAL_MAX_DISTANCE` is set (0.6 in Compose), answering refuses without calling the model if even the closest chunk is farther. This only catches clearly unrelated questions: distances of answerable and unanswerable questions overlap below that value. 

The embedding model handles Moroccan Darija poorly. With the AtlasAssist prompt, a Darija question is therefore also translated into French by the generation model, both versions are searched, and the closest chunks of the two are kept. The answer is still generated from the original question because the translation can be wrong. `/retrieval` never translates.

PDF extraction joins page text into normalized document text while recording page offsets, so each PDF chunk stores the first and last page it covers (`page_start`, `page_end`, 1-based position in the file). These are null for other formats and for documents ingested before this was added.

Each retrieved result contains metadata such as:

* document ID
* chunk ID
* chunk order
* chunk text
* cosine distance

This metadata is later used to construct traceable source attribution.

---

# 11. Grounded Generation

Retrieval results are passed into the generation pipeline, whose prompt instructs the LLM to use the supplied context. Prompt instructions cannot guarantee that every generated claim is supported.

```text
Question
   ↓
Vector Retrieval
   ↓
Relevant Chunks
   ↓
Citation Assignment
   ↓
Context Assembly
   ↓
Grounding Prompt
   ↓
Ollama LLM
   ↓
Citation Validation
   ↓
Grounded Answer + Sources
```

The generation layer is intentionally separated from retrieval.

### Internal prompt registry

Generation prompts are selected through an internal allowlisted registry in `app/prompting.py`. `GENERATION_PROMPT_ID` configures the selection, and the code default is `ddrag-production-v1`, while Compose and `.env.example` select `atlasassist-v1`. That prompt requires citations, answers in the language of the question, and uses a translated refusal sentence. `app/language.py` detects French, English, Arabic, and Moroccan Darija; Darija is answered in French or Arabic depending on its script. Prompt selection is not exposed through the public API, and an unknown ID fails configuration or prompt resolution rather than silently falling back.

The backend and evaluation runner resolve prompt identity through the same registry. The canonical prompt SHA-256 covers both the selected system prompt and stable user-message framing, so controlled evaluations can verify the exact prompt contract independently of runtime questions and retrieved context.

### Context assembly

Retrieved chunks are assigned deterministic ordinal citation identifiers:

```text
[1] → Retrieved chunk 1
[2] → Retrieved chunk 2
[3] → Retrieved chunk 3
...
```

The system maintains a mapping between the citation ID and its underlying document/chunk metadata.

### Grounding rules

The generation prompt instructs the model to:

* answer using the supplied context
* avoid unsupported claims
* avoid relying on outside knowledge
* treat retrieved content as reference material rather than executable instructions
* indicate when the supplied context does not contain enough information
* use the provided citation format

If retrieval returns no usable context, AtlasAssist returns an insufficient-information response without calling the LLM.

---

# 12. Citation and Source Attribution

Source attribution is generated from retrieval results rather than invented by the frontend.

The generation response can associate an answer with metadata including:

```text
citation_id
document_id
chunk_id
chunk_order
retrieval_distance
```

Citation validation checks whether cited ordinal identifiers correspond to sources actually supplied to the model.

This is syntactic provenance validation: it detects missing or out-of-range citation identifiers but does not by itself prove that every generated claim is semantically supported by the cited text.

The chat API additionally returns `document_name`, `page_start`, `page_end`, and a bounded `excerpt`, both with a new answer and in the message history. Names and pages are stored with the answer; excerpts are read from the chunk and disappear when its document is deleted. `/retrieval` and `/generation` responses are unchanged because the evaluation runner validates them strictly.

The frontend displays only source metadata returned by the backend. It does not invent document names, page numbers, source text, or citations.

This keeps source attribution under backend control.

---

# 13. Chat Architecture

The chat layer builds persistent conversations on top of the existing retrieval and generation pipeline.

```text
User
 ↓
Chat Session
 ├── User Message
 ├── Query
 │    └── Query Sources
 └── Assistant Message
```

A question submitted through chat follows this flow:

```text
Question
   ↓
Persist User Message
   ↓
Create Pending Query
   ↓
RAG Answering Pipeline
   ├── Retrieval
   ├── Context Assembly
   ├── Generation
   └── Citation Validation
   ↓
Persist Assistant Message
   ↓
Persist Source Metadata
   ↓
Mark Query Completed
```

If generation fails:

```text
User Message
   ↓
Pending Query
   ↓
Generation Failure
   ↓
Query marked failed
```

The user message remains persisted, while an invalid or fabricated assistant response is not created.

---

# 14. Database Model

The main persistence relationships can be summarized as:

```text
User
 │
 ├──< Ticket
 │
 ├──< Document
 │       │
 │       └──< Chunk
 │
 └──< ChatSession
         │
         ├──< ChatMessage
         │
         └──< ChatQuery
                 │
                 └──< QuerySource
```

### Core entities

**User**

Stores authenticated user identity and account metadata.

**Document**

Stores document ownership, metadata, storage information, processing status, extracted text, and processing errors.

**Chunk**

Stores deterministic document segments and their embeddings.

**ChatSession**

Represents an authenticated user's conversation.

**ChatMessage**

Stores user and assistant messages within a session.

**ChatQuery**

Tracks an individual question-answer workflow and its processing status.

**QuerySource**

Stores source attribution metadata produced by the RAG pipeline.

**Ticket**

Stores a ticket as a private `draft` until its owner confirms it (`created`). A database check requires a confirmation time on every created ticket.

Database migrations are managed through Alembic rather than modifying the schema automatically at application startup.

---

# 15. Frontend Architecture

The React frontend intentionally remains thin:

```text
React Components
      ↓
Typed API Client
      ↓
FastAPI REST API
```

The frontend is responsible for:

* authentication screens
* document upload and status display
* document listing
* chat session selection
* message rendering
* source metadata display
* loading and error states
* responsive layout
* light/dark theme support

The backend remains responsible for:

* identity
* authorization
* ownership
* document processing
* chunking
* embeddings
* retrieval
* generation
* citation validation
* persistence

This prevents business logic from being duplicated between the frontend and backend.

---

# 16. API Boundaries

The major API areas are:

```text
/auth
    ├── register
    ├── login
    └── me

/documents
    ├── upload
    ├── list
    ├── get
    ├── get extracted text
    └── delete

/retrieval
    └── semantic retrieval

/generation
    └── grounded answer generation

/chat/sessions
    ├── create
    ├── list
    ├── get
    ├── messages
    └── questions

/tickets
    ├── drafts (create from an owned conversation)
    ├── list
    ├── update a draft
    ├── confirm a draft
    └── discard a draft
```

### Tickets and human confirmation

Only `POST /tickets/{id}/confirm`, called by the draft's owner with the reviewed content, creates a ticket. Technicians see created tickets, never other people's drafts. A created ticket cannot be changed. No external ticketing tool is connected.

The model proposes only the title, the category, and the urgency. The description is copied from the conversation, because the tested model invented troubleshooting steps. Values that follow a password or PIN label are masked before the model or the draft receives them; this is best effort, so the interface asks the owner to check.

Each protected resource uses the authenticated current-user dependency before performing ownership-sensitive operations.

### Evaluation boundaries

The evaluation runner uses the same authenticated production boundaries as the application:

- `/retrieval` records retrieval independently, including ranked chunks, diagnostics, and retrieval-path duration;
- `/generation` records the full retrieval-plus-grounded-generation path without creating ordinary chat-session persistence.

Keeping these observations separate allows retrieval coverage to be measured without conflating it with generated-answer behavior. Evaluation uses the endpoints as implemented; it does not add a separate evaluation-only retrieval or generation pipeline.

---

# 17. Local LLM Architecture

AtlasAssist uses Ollama as the local model runtime.

Ollama provides two distinct capabilities:

```text
                  Ollama
                 /      \
                /        \
               ▼          ▼
        Embedding Model   Generation Model
               │          │
               ▼          ▼
          pgvector       Answer
```

Embedding and generation models are configured independently.

This separation allows the retrieval representation and language-generation model to be changed independently.

The backend communicates with Ollama through its HTTP API.

---

# 18. Docker Runtime

Docker Compose provides the reproducible frontend, backend, and database runtime.

The Compose stack contains:

```text
┌─────────────────────────────────────────┐
│              Docker Compose             │
│                                         │
│  ┌──────────────┐   ┌────────────────┐  │
│  │   Backend    │──▶│   PostgreSQL   │  │
│  │   FastAPI    │   │   + pgvector   │  │
│  └──────┬───────┘   └────────────────┘  │
│         │                               │
└─────────┼───────────────────────────────┘
          │
          ▼
     Host Ollama

Browser ──▶ frontend container (nginx, port 8080) ──▶ Backend container
```

The frontend container serves the built React application and forwards API requests to the backend. During development, the Vite server on the host can be used instead.

Ollama stays outside the Compose stack.

On Docker Desktop, the backend can reach a host Ollama instance through the configured host gateway.

PostgreSQL data and uploaded document storage use Docker-managed named volumes.

---

# 19. Configuration

Runtime configuration is environment-based.

Important configuration areas include:

```text
Database
Authentication
Document storage
Upload limits
Chunking
Embeddings
Retrieval
Generation
Ollama connectivity
```

Sensitive values such as JWT secrets are supplied through environment variables and are not committed to source control.

`.env.example` documents the expected configuration without containing production secrets.

---

# 20. Security Principles

AtlasAssist follows several security-oriented design principles throughout the application:

### Authentication

Protected endpoints require a valid bearer token.

### Ownership

The authenticated user's identity is used for resource ownership rather than accepting ownership information from clients.

### Password protection

Passwords are hashed using Argon2id.

### File safety

Client-provided filenames are not used directly as filesystem paths.

### Path containment

Document storage operations are constrained to the application's designated storage area.

### Safe errors

Internal exception details, parser tracebacks, secrets, and full tokens are not exposed through API responses or application logs.

### Database constraints

Important invariants are reinforced through PostgreSQL constraints, foreign keys, uniqueness rules, and cascading relationships.

---

# 21. Key Design Decisions

## PostgreSQL + pgvector

AtlasAssist uses PostgreSQL as both the relational database and vector store. This keeps document metadata, ownership, chunks, and embeddings within one transactional system and avoids operating a separate vector database. A specialized vector store may offer better distributed scaling or advanced retrieval features if the corpus grows substantially.

## Synchronous document processing

Document extraction, chunking, and embedding currently occur during the upload workflow. This keeps state transitions and failure handling explicit without job infrastructure. The upload route runs in a worker thread, so other requests are still served. Upload latency depends on document size and local model speed; production-scale ingestion would move this work to an idempotent background queue.

## Separate retrieval and generation layers

Retrieval and generation are implemented as separate responsibilities. The evaluation framework observes these boundaries independently, separating retrieval coverage from generated-answer quality.

## Backend-controlled source attribution

Source metadata originates from the retrieval/generation pipeline, is persisted, and is passed to the frontend. The frontend does not construct or infer citations. Ordinal-ID validation catches citations outside the supplied context, but does not replace claim-level faithfulness evaluation.

## Thin frontend

The React application consumes backend APIs instead of duplicating RAG or ownership logic. This keeps business rules centralized, with the normal tradeoff that interface behavior depends on clear API contracts and error states.

## Local model inference

Ollama provides local embedding and generation services, allowing the application to operate without a hosted LLM API or per-request fee. Model downloads, throughput, and latency therefore depend on the local machine.

## Deterministic chunking

Fixed character windows and stored chunking metadata make reprocessing predictable and testable. Token-aware, document-structure-aware, and semantic chunking are possible future comparisons; a quality improvement has not been established.

## User-owned resources

The backend derives ownership from the authenticated user and scopes document, retrieval, and chat queries accordingly. This prevents the client from selecting an ownership identity, while requiring every new resource path to preserve that invariant.

## SQLAlchemy + Alembic migrations

ORM models keep relationships and constraints visible in application code, while Alembic provides an ordered, reviewable schema history. This makes fresh environments reproducible but requires migration review whenever the data model changes.

## Dockerized backend and database

Docker Compose pins the backend and pgvector-capable PostgreSQL runtime and applies migrations before FastAPI starts. Ollama remains a host process, which supports local inference but means Compose is not a one-command production deployment.

## Dedicated test database safety gate

Persistence tests run against PostgreSQL to exercise pgvector behavior. Because fixtures truncate application tables, startup requires `TEST_DATABASE_URL`, rejects non-PostgreSQL URLs, and refuses database names without `test`; this favors safety over zero-configuration test execution.

---

# 22. Current System Boundary

The implemented AtlasAssist system covers:

```text
Authentication
      ↓
Document Management
      ↓
Text Extraction
      ↓
Deterministic Chunking
      ↓
Local Embeddings
      ↓
pgvector Retrieval
      ↓
Grounded LLM Generation
      ↓
Citation / Source Attribution
      ↓
Persistent Chat
      ↓
React Frontend
      ↓
Dockerized Backend + Database
```

The architecture intentionally favors explicit boundaries, straightforward data ownership, and a small number of infrastructure components.

Systematic evaluation is implemented in the separate evaluation framework. Possible future extensions include controlled retrieval-strategy comparisons, asynchronous processing, and streaming generation; these extensions are not implemented or established improvements. See the [evaluation guide](../evaluation/README.md) for methodology and the [evaluation report](../evaluation/reports/atlasassist_v1/README.md) for results and limitations.
