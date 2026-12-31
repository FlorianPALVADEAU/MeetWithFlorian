# Meet Florian

Conversational portfolio: ask a question about Florian's background. Every answer comes from public sheets.
This is a personal prototype. Current state: a 3D office around the conversation, in French and English.

## Run locally

Needs uv and Node.

```bash
cd api && uv sync && uv run uvicorn app.main:app --reload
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

`web/public/share.jpg` is the image of a shared link. The public address in shared links, `robots.txt` and `sitemap.xml`
is the production domain of the Vercel project.

With the "reduce motion" setting of the system, nothing moves by itself.

## Knowledge

`api/knowledge/<id>.md` is the only content the AI knows, so put nothing private there. Write it in English only: the
model answers in the language of the question. Front matter: `title`, optional `title_fr`, `scene` (medal, monitor,
certificates), `link`, and `words`. Restart the API after a change.

Every sheet goes to the model with each question, the closest first. `search` in `api/app/knowledge.py` ranks them with
BM25, a word count that gives rare words more weight. The approved questions and answers bring the French words that the
sheets do not have. When a question still misses its sheet, add what visitors say to `words`, in both languages.

An embedding model (2.2 GB) and pgvector did this before. On the 56 free questions of the evaluation that have a clear
subject, the right sheet was in the first three 54 times with them, and is 55 times now. Those questions also served to
choose the `words`, so the real gap may be a little different.

## Approved answers

`api/knowledge/answers.yaml` holds the ready-made questions and their answers, in French and English. The page offers three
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
cd api && uv run pytest
```

## Deploy

One Vercel project holds the page and the API (`vercel.json`): `/api/` goes to FastAPI, the rest to Next.js. A push to
`main` deploys both. The free plan is enough. Conversations and counters live in a Redis database, because two requests
can reach two processes. Without `REDIS_URL`, the API uses its own memory on a computer, and refuses to start on Vercel.

1. In AWS, create an IAM user whose only policy is `api/bedrock-policy.json`, then an access key for it.
2. In Vercel, import this repository. Keep the root directory at the root of the repository, and choose the "Services"
   preset if Vercel asks.
3. In Storage, create an Upstash Redis database (free plan, Frankfurt) and connect it to the project: it sets `REDIS_URL`.
4. Add the environment variables:

   | Name | Value |
   | --- | --- |
   | `MODEL_PROVIDER` | `bedrock` |
   | `AWS_REGION` | `eu-north-1` |
   | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | the key of step 1 |
   | `API_KEY` | any long secret: `openssl rand -hex 32` |

5. Deploy again, then add the domain.
6. In the portfolio, set `CHAT_API_URL` (`https://`, the domain, `/api`) and `CHAT_API_KEY` (the value of `API_KEY`),
   then redeploy it.

One visitor can send 100 requests in 10 minutes. The visitors of the portfolio all arrive from its server: it shows
`API_KEY` and gives the address of each one in `X-Visitor`, so the same limit applies to them.

## Known limits

- Every sheet is sent to the model, the closest to the question first (about 4,500 tokens in all). The search only ranks
  them. Limit the list when they no longer fit in a prompt.
- The checks catch a wrong number, not a wrong sentence: a valid source does not prove that the answer reads it
  correctly. `uv run python evals/run_eval.py` asks the 75 cases of `api/evals/questions.json` to a running API. Also read
  the answers: a good score hides poor ones.
- A new AWS account has a low Bedrock quota: two conversations at once are enough to exceed it. Ask for an increase
  before going live.
- The CV link follows the language of the page, but palvadeau.ch serves the same French PDF for every language.
