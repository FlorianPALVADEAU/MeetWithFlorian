# Meet Florian

Conversational portfolio: ask a question about Florian's background and see the public sheet that supports the answer.
This is a personal prototype. Current state: a chat page in French and English. The 3D desk is not built yet.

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

Open http://localhost:3000: it leads to `/fr` or `/en`, depending on the language of the browser. `/console` is a test
console that shows the raw events of the API. It exists in development only.

By default no AI model is called: the approved answers work, and any other answer is an excerpt of a sheet, labelled as
such.

To use Amazon Bedrock (on demand, pay per token), configure AWS credentials, then start the API with
`MODEL_PROVIDER=bedrock`. Optional: `AWS_REGION` (eu-north-1), `BEDROCK_MODEL_ID` (eu.amazon.nova-lite-v1:0),
`DAILY_MESSAGE_CAP` (200). The `eu.` profile can route requests to other EU regions.

## Knowledge

`knowledge/<id>.md` is the only indexed content, so put nothing private there. Write it in English only: the model
answers in the language of the question. Front matter: `title`, optional `title_fr`, `scene` (medal, monitor,
certificates) and `link`. Each `##` section is a chunk. After a change, run `uv run python -m app.knowledge`: only
changed files are embedded. Embeddings run locally at no cost (`intfloat/multilingual-e5-large`, about 2.2 GB,
downloaded on first run).
Changing `EMBEDDING_MODEL` or `EMBEDDING_DIM` in `api/app/knowledge.py` needs a full re-index: drop the `chunks` and
`documents` tables (`DROP TABLE chunks, documents;`) in both databases, then run the command again.

## Approved answers

`knowledge/answers.yaml` holds the ready-made questions and their answers, in French and English. The page offers three
of them at the start and after each answer, so a visitor can hold the whole conversation without typing. They are served
word for word, at once, without calling the model. The rules are at the top of the file, and `uv run pytest` checks them.
Keep more than 20 questions, the message limit of a session. Edits are live without a restart.

Any other question goes to the model, with every sheet and the whole conversation. The model first fills private notes
(what is asked, what the sheets say, what is missing, its verdict), then writes. The sheet about limits (`adequation`) is
sent only when the question is close to it. `api/app/checks.py` then removes the
sentences that state a number, an address or a link absent from the cited sheets, that claim to be Florian or a human, or
that the visitor has already read. If too little is left, the model gets one more try, then the page says that it does
not know.

## Test

```bash
$PG/createdb -h 127.0.0.1 -p 5544 -U meet meet_test   # once
cd api && uv run pytest
```

## Known limits

- Every sheet is sent to the model, the closest to the question first (about 4,500 tokens in all). The search only ranks
  them. Limit the list when they no longer fit in a prompt.
- The checks catch a wrong number, not a wrong sentence: a valid source does not prove that the answer reads it
  correctly. `uv run python evals/run_eval.py` asks the 75 cases of `api/evals/questions.json` to a running API. Also read
  the answers: a good score hides poor ones.
- A new AWS account has a low Bedrock quota: two conversations at once are enough to exceed it. Ask for an increase
  before going live.
- The CV link follows the language of the page, but palvadeau.ch serves the same French PDF for every language.
- Sessions and usage counters are in memory and reset on restart.
