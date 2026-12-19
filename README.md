

# Graphite

### Codebase Intelligence & Dependency Exploration

Graphite is a developer workbench for understanding unfamiliar codebases. It indexes Git repositories, extracts code structures and relationships, and presents them through an interactive dependency graph.

It combines structural code analysis, semantic search, and context-aware repository queries to help developers navigate projects, locate relevant implementations, and understand how different components connect.

---

## Overview

Understanding a large codebase often requires navigating multiple files, tracing dependencies, and identifying how different components interact.

Graphite addresses this by converting repository source code into a searchable graph of files, classes, functions, and their relationships.

Rather than relying exclusively on text-based search, Graphite provides multiple ways to explore a repository:

- Navigate code structures through an interactive dependency graph.
- Search for relevant code using keywords or natural-language descriptions.
- Inspect source files and extracted code symbols.
- Ask questions about repository implementation using retrieved source context.
- Manage indexed repositories from a centralized interface.

## Features

### 1. Repository Indexing

- Clone and index public Git repositories.
- Identify source files, classes, functions, and other code structures.
- Extract imports, function calls, inheritance, and containment relationships.
- Store extracted structures and relationships in Neo4j.
- Generate semantic embeddings locally using FastEmbed.

### 2. Interactive Code Graph

- Explore repository structures using Cytoscape.js.
- Visualize relationships between files and code symbols.
- Navigate dependencies through graph exploration.
- Inspect indexed nodes and their associated source information.

### 3. Hybrid Code Search

Graphite combines two retrieval approaches:

- **Keyword search:** Finds matches using code names, paths, signatures, documentation, and available source previews.
- **Semantic search:** Uses vector similarity to retrieve code relevant to a natural-language query.
- **Hybrid search:** Combines lexical and semantic retrieval to improve result coverage.

Semantic embeddings are generated locally using FastEmbed rather than an external embedding API.

### 4. Repository Question Answering

- Submit natural-language questions about an indexed repository.
- Retrieve relevant code structures and source snippets.
- Provide the retrieved context to the configured Gemini model.
- Generate answers grounded in the available repository context.

### 5. Repository Management

- Add repositories using public Git URLs.
- Monitor indexing status.
- Reindex repositories when necessary.
- Remove repositories and their associated graph data, vector indexes, and local clones.

---

## Architecture

Graphite follows a containerized frontend-backend architecture with Neo4j as its graph and vector storage layer.

```text
                 ┌──────────────────────┐
                 │     React Frontend   │
                 │  TypeScript + Vite   │
                 └──────────┬───────────┘
                            │
                         REST API
                            │
                 ┌──────────▼───────────┐
                 │     FastAPI Backend  │
                 │                      │
                 │  Repository Manager  │
                 │  Code Indexer        │
                 │  Search Engine       │
                 │  Q&A Integration     │
                 └──────┬─────────┬─────┘
                        │         │
              ┌─────────▼───┐  ┌──▼────────────┐
              │   Neo4j     │  │   FastEmbed   │
              │             │  │               │
              │ Code Graph  │  │ Local Vector  │
              │ Vector Index│  │ Embeddings    │
              └─────────────┘  └───────────────┘
                        │
                 Retrieved Context
                        │
                 ┌──────▼───────────┐
                 │   Gemini API     │
                 │ Repository Q&A   │
                 └──────────────────┘
```

### Indexing Workflow

1. A repository is submitted through the frontend.
2. The backend clones the repository into its local workspace.
3. Source files are scanned and parsed.
4. Code entities and statically inferred relationships are extracted.
5. FastEmbed generates vector representations for eligible code nodes.
6. Neo4j stores the graph structures, relationships, and embeddings.
7. The indexed repository becomes available for graph exploration and search.

### Question Answering Workflow

1. A user submits a question about a repository.
2. Graphite retrieves relevant indexed code using its search pipeline.
3. Relevant source snippets are collected from the local repository clone.
4. The selected context and question are sent to Gemini.
5. Gemini generates a response using the supplied repository context.

---

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Graph Visualization | Cytoscape.js |
| Backend | Python, FastAPI |
| Graph Database | Neo4j Community |
| Vector Embeddings | FastEmbed |
| Embedding Model | BAAI/bge-small-en-v1.5 |
| LLM Integration | Google Gemini API |
| Containerization | Docker, Docker Compose |

---

## Getting Started

### Prerequisites

Before running Graphite, ensure the following are installed:

- Docker Desktop
- Docker Desktop configured with the WSL 2 backend
- Git
- A Google AI Studio API key (required only for repository Q&A)

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/Graphite.git
cd Graphite
```

### 2. Configure environment variables

Create a local environment file from the example:

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env
```

**Linux / macOS:**

```bash
cp .env.example .env
```

Open `.env` and configure the required variables.

Example:

```env
NEO4J_PASSWORD=your_secure_password

GEMINI_API_KEY=your_google_ai_studio_api_key
GEMINI_CHAT_MODEL=your_supported_gemini_model_id
```

Use a model ID supported by your Google AI Studio API key.

Never commit `.env` or expose API credentials publicly.

### 3. Build and start the application

From the directory containing `docker-compose.yml`, execute:

```bash
docker compose up --build -d
```

Check the running containers:

```bash
docker compose ps
```

### 4. Access Graphite

| Service | URL |
|---|---|
| Graphite Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API Documentation | http://localhost:8000/docs |
| Neo4j Browser | http://localhost:7474 |

### 5. Stop the application

```bash
docker compose down
```

To stop the application and also remove its persistent Neo4j database volume:

```bash
docker compose down -v
```

**Warning:** The second command deletes persistent Neo4j data. Use it only when you intentionally want to reset the database.

---

## Environment Configuration

| Variable | Description |
|---|---|
| `NEO4J_PASSWORD` | Password used for Neo4j authentication |
| `GEMINI_API_KEY` | Google AI Studio API key |
| `GEMINI_CHAT_MODEL` | Gemini model identifier used for repository Q&A |

Keyword search and local semantic embedding generation do not require a Gemini API key.

Gemini is used for repository question answering, not embedding generation.

---

## API Reference

Graphite exposes REST endpoints through its FastAPI backend.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Check API health and chat configuration |
| GET | `/api/repos` | List indexed repositories |
| POST | `/api/repos` | Add a repository |
| GET | `/api/repos/{repo_id}/graph` | Retrieve repository graph |
| GET | `/api/repos/{repo_id}/search` | Search indexed code |
| POST | `/api/repos/{repo_id}/ask` | Ask questions about a repository |
| DELETE | `/api/repos/{repo_id}` | Remove a repository |

Interactive API documentation is available at:

`http://localhost:8000/docs`

---

## Storage and Data Management

Graphite uses Neo4j to store extracted code structures, graph relationships, and vector indexes.

Local repository clones and embedding model cache are maintained separately through Docker volume or directory mounts.

The repository removal functionality deletes the selected repository's indexed graph data, vector index, and local clone without deleting the shared Neo4j database volume.

---

## Current Limitations

Graphite is designed as a local, single-user codebase exploration tool. Some aspects of its analysis are intentionally conservative.

- Static parsing does not execute application code or capture runtime behavior.
- Python uses AST-based parsing, while several other languages rely on declaration and import pattern extraction.
- Function-call and inheritance relationships may be inferred rather than compiler-resolved.
- Language coverage and relationship extraction quality vary by language.
- Search results depend on the indexed metadata, available source previews, and retrieved context.
- Repository Q&A depends on the configured Gemini model, API availability, and request quotas.
- Public HTTP(S) Git repository URLs are supported by default; private repository authentication is not configured.
- The current build is not designed for multi-user or public production deployment.

Before exposing Graphite beyond a trusted local environment, additional authentication, authorization, rate limiting, secret management, audit logging, and network security controls are required.

---

## Troubleshooting

### Check container status

```bash
docker compose ps
```

### View backend logs

```bash
docker compose logs --tail=100 api
```

### View frontend logs

```bash
docker compose logs --tail=100 frontend
```

### View Neo4j logs

```bash
docker compose logs --tail=100 neo4j
```

### Check API health

```bash
curl http://localhost:8000/api/health
```

### Semantic model download issues

FastEmbed downloads its embedding model during the initial indexing process. If the download fails, inspect the backend logs and check network connectivity.

### Gemini API errors

Check the API key, configured model identifier, API availability, and quota information. Gemini errors do not necessarily indicate a problem with local indexing or semantic search.

---

## Privacy and Security

- API credentials should remain in local environment files.
- Indexed repository clones should not be committed to this repository.
- Local semantic embeddings are generated using FastEmbed.
- Repository source excerpts selected for question answering are transmitted to Google Gemini.
- Do not submit proprietary or confidential source code to an external model provider unless you have permission to do so.

---

## License

This project is currently distributed without an explicit open-source license. All rights and permissions remain subject to the repository owner's decision until a license is added.

