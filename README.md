# Graphite — Codebase Workbench

Graphite indexes a Git repository into a navigable code graph. It extracts files, symbols and statically inferred relationships, then lets you inspect source, search by intent and ask questions grounded in retrieved code.

## Stack

- React, TypeScript and Vite
- FastAPI and Python
- Neo4j Community for graph and vector indexes
- Cytoscape.js for graph exploration
- Google Gemini API for repository Q&A
- FastEmbed (`BAAI/bge-small-en-v1.5`) for local semantic embeddings

## Run locally with Docker

1. Install Docker Desktop with the WSL 2 backend enabled.
2. Extract the project.
3. Copy `.env.example` to `.env`.
4. Set a strong `NEO4J_PASSWORD` before exposing the database beyond localhost.
5. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey) and put it in `.env` as `GEMINI_API_KEY`.
6. From the directory containing `docker-compose.yml`, run:

   ```powershell
   docker compose up --build -d
   docker compose ps
   ```

7. Open `http://localhost:5173`.

The Compose project name remains `codexa` to preserve the Neo4j data volume created by the previous Codexa 3.x build. The application is branded Graphite.

## Search and assistant

- **Keyword search** works without an API key.
- **Semantic search** uses FastEmbed locally on the CPU and stores 384-dimensional embeddings in per-repository Neo4j vector indexes. It does not send code to an embedding API.
- **Hybrid search** combines local semantic matches with exact symbol/path matches.
- **Ask Graphite** retrieves relevant indexed source and sends the question plus selected source context to the configured Gemini model.

Gemini configuration:

```dotenv
GEMINI_API_KEY=your_google_ai_studio_api_key
GEMINI_CHAT_MODEL=gemini-3.8-flash
```

`GEMINI_CHAT_MODEL` is configurable. Use a model ID enabled for your Google AI Studio API key. Gemini is used for chat only; FastEmbed continues to handle semantic embeddings locally. Google API usage and quotas depend on your Google AI Studio project and selected model. Repository source excerpts included in retrieved context are sent to Google's Gemini API when you use Ask Graphite. Do not enable this for code you are not allowed to send to an external provider.

If the API key or model is rejected, check the backend output with:

```powershell
docker compose logs --tail=100 api
```

## Repository management

Use **Remove** in the repository header to delete that repository's graph nodes, vector index and local clone. Deletion is blocked while indexing is in progress. The shared Neo4j database volume is not deleted.

## Current analysis boundaries

- The indexer performs static parsing and conservative relationship inference. It does not execute application code or trace runtime behavior.
- Language parsing quality varies; Python uses the standard-library AST, while several other languages use conservative declaration/import patterns.
- Calls and inheritance relationships marked inferred are not compiler-resolved proofs.
- Public HTTP(S) Git clone URLs are supported by default. Private repository authentication is not configured in this build.
- This is a local single-user workbench, not a hardened multi-tenant deployment. Before production exposure, add authentication, authorization, rate limits, request-size limits, secret management, audit logging, backups and deployment-specific network controls.

## Useful endpoints

- `GET /api/health` (reports whether Gemini chat is configured, without exposing the key)
- `GET /api/repos`
- `POST /api/repos`
- `GET /api/repos/{repo_id}/graph`
- `GET /api/repos/{repo_id}/search?q=...&mode=hybrid`
- `POST /api/repos/{repo_id}/ask`
- `DELETE /api/repos/{repo_id}`
- Interactive API docs: `http://localhost:8000/docs`

## Local semantic search

Graphite uses FastEmbed with the compact `BAAI/bge-small-en-v1.5` model for local CPU embeddings. Semantic indexing and queries do not require a Gemini key. On the first indexing run, the backend downloads the embedding model into its container. Existing repositories should be reindexed after changing embedding models or graph/index schema; this Gemini chat-provider change does not change the embedding model or vector dimensions, so a chat-only provider switch does not by itself require reindexing. The vector index uses a `graphite_vec384_` name.

If the model download is blocked, check backend logs with `docker compose logs --tail=100 api`.
