# Meet Florian

Conversational portfolio: ask a question about Florian's background. Every answer comes from public sheets.
This is a personal prototype. Current state: a 3D office around the conversation, in French and English.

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

## 3D scene

`web/app/[lang]/scene` shows an office in Geneva at the end of the day. It loads after the page. Without WebGL, the
portrait takes its place and the conversation works the same.

- `room.tsx`: the walls, the window, the furniture and their positions, in metres.
- `desk.tsx`: the objects drawn in code. A click on the screen, the medal or the certificates asks the question set in
  `text.ts`.
- `stage.tsx`: the light and the camera. It frames the scene in the space that the conversation leaves free, and moves
  towards the `scene` of the first sheet cited. With little room, on a phone, it frames only the character.
- `play.ts`: the pace of the text (`WORD`) and the shapes of the mouth.
- `florian.tsx`: the character. He blinks, looks up while the answer is prepared, moves his mouth
  while the text appears, and looks at the object he talks about.

The character is a drawing, not a 3D model. `web/public/florian` holds the drawing without its irises, one iris, and a
depth image that gives it a relief, so the head can turn by about 10°. The shader draws the eyes, the eyelids and the
inside of the mouth from curves measured on the drawing: a new drawing needs new curves.

Credits: furniture and textures from [Poly Haven](https://polyhaven.com) (CC0), compressed with
`gltf-transform optimize`. View:
["Jet d'eau - Mont Blanc"](https://commons.wikimedia.org/wiki/File:Jet_d%27eau_-_Mont_Blanc.jpg) by lilo9948,
CC BY-SA 4.0, cropped, with the foreground raised. The modified photo keeps this licence, and the page must
credit it: the credit is in the privacy window.

`evidence.ts` holds what the page shows beside an answer: photos, links to
the projects, and the links that verify the certificates.

Set `SITE_URL` (such as `https://meet.palvadeau.ch`) when you build the page: shared links, `robots.txt` and
`sitemap.xml` need its public address. `web/public/share.jpg` is the image of a shared link.

With the "reduce motion" setting of the system, nothing moves by itself.

## Knowledge

`knowledge/<id>.md` is the only indexed content, so put nothing private there. Write it in English only: the model
answers in the language of the question. Front matter: `title`, optional `title_fr`, `scene` (medal, monitor,
certificates) and `link`. Each `##` section is a chunk. After a change, run `uv run python -m app.knowledge`: only
changed files are embedded. Embeddings run locally at no cost (`intfloat/multilingual-e5-large`, about 2.2 GB,
downloaded on first run to
`~/.cache/fastembed`, or to `FASTEMBED_CACHE_PATH`).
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

## Deploy the API

A push to `main` that changes the API or the sheets runs the tests, builds the image, then deploys that commit over SSH
(`.github/workflows/api.yml`). If the new version does not start, the server goes back to the previous one. Nothing is
deployed until the `DEPLOY_HOST` variable exists.

The server needs Docker with Compose, 4 GB of memory, 20 GB of disk, ports 80 and 443 open, and a domain that points to
it. `compose.yaml` runs the API, Postgres and Caddy, which handles HTTPS and refuses any call without `API_KEY`.

1. In AWS, create an IAM user whose only policy is `deploy/bedrock-policy.json`, then an access key for it.
2. On the server, create a `deploy` user in the `docker` group. As that user:

   ```bash
   git clone https://github.com/FlorianPALVADEAU/MeetWithFlorian.git ~/meet-florian && cd ~/meet-florian
   cp .env.example .env && chmod 600 .env    # then fill it in
   deploy/deploy.sh "$(git rev-parse HEAD)"  # the first start downloads the embedding model: allow 15 minutes
   ```

3. Create a key for GitHub with `ssh-keygen -t ed25519 -N "" -f github-deploy`. Add the public half to
   `~/.ssh/authorized_keys` of `deploy`, limited to the deploy script:

   ```
   command="/home/deploy/meet-florian/deploy/deploy.sh",restrict ssh-ed25519 AAAA...
   ```

4. In the settings of the GitHub repository, add the secret `DEPLOY_SSH_KEY` (the private half) and the variables
   `DEPLOY_KNOWN_HOSTS` (output of `ssh-keyscan <host>`) and `DEPLOY_HOST`. The next push deploys.
5. In the portfolio, set `CHAT_API_URL` (`https://` and the domain) and `CHAT_API_KEY` (the same value as `API_KEY`),
   then redeploy it.

A deployment interrupts the chat for a few seconds, longer when sheets changed, and ends the open conversations. The
first question that reaches the model afterwards waits for the embedding model to load.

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
