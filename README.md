# Meet Florian

Conversational portfolio: ask a question about Florian's background and see the public sheet that supports the answer.
This is a personal prototype. Current state: bilingual text mode. The 3D desk is not built yet.

## Run locally

Needs uv, Node, and PostgreSQL with pgvector (`brew install postgresql@18 pgvector`).

```bash
PG=/opt/homebrew/opt/postgresql@18/bin
$PG/initdb -D .pgdata -U meet --auth=trust        # once
$PG/pg_ctl -D .pgdata -o "-p 5544 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -l .pgdata/server.log start
$PG/createdb -h 127.0.0.1 -p 5544 -U meet meet    # once
cd api && uv sync && uv run python -m app.knowledge && uv run uvicorn app.main:app --reload
cd web && npm install && npm run dev
```

Open http://localhost:3000. By default no AI model is called: answers are recorded excerpts, labelled as such.

To use Amazon Bedrock (on demand, pay per token), configure AWS credentials, then start the API with
`MODEL_PROVIDER=bedrock`. Optional: `AWS_REGION` (eu-north-1), `BEDROCK_MODEL_ID` (eu.amazon.nova-micro-v1:0),
`DAILY_MESSAGE_CAP` (200). The `eu.` profile can route requests to other EU regions.

## Knowledge

`knowledge/<id>.md` is the only indexed content, so put nothing private there. Write it in English only: the model
answers in the language of the question. Front matter: `title`,
optional `scene` (medal, monitor, certificates) and `link`. Each `##` section is a chunk. After a change, run
`uv run python -m app.knowledge`: only changed files are embedded. Embeddings run locally at no cost
(`intfloat/multilingual-e5-large`, about 2.2 GB, downloaded on first run).
Changing `EMBEDDING_MODEL` or `EMBEDDING_DIM` in `api/app/knowledge.py` needs a full re-index: drop the `chunks` and
`documents` tables (`DROP TABLE chunks, documents;`) in both databases, then run the command again.

## Test

```bash
$PG/createdb -h 127.0.0.1 -p 5544 -U meet meet_test   # once
cd api && uv run pytest
```

## Known limits

- Retrieval is judged by the language model, not by a score threshold: the e5 scores of off-topic and on-topic
  questions overlap. Retrieval is measured on `api/evals/questions.json` (`uv run python evals/run_eval.py`).
- A valid source reference does not prove the answer reads it correctly. Review answers manually.
- Sessions and usage counters are in memory and reset on restart.
