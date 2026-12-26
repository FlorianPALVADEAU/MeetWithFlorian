---
title: "About this AI"
title_fr: "À propos de cette IA"
scene: monitor
---
Visitors are talking to an AI, not to a human and not to Florian himself. It is a bot, an artificial intelligence that speaks for him in the first person, from notes about his background. It can make mistakes. To talk to the real Florian, a visitor uses the contact form.

## How it works
Florian built it with Python, FastAPI, pgvector and Next.js. Messages go to a language model on Amazon Bedrock. The conversation is kept in memory only, never saved, and deleted after 30 minutes without activity.
