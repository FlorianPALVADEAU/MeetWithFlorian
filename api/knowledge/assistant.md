---
title: "About this AI"
title_fr: "À propos de cette IA"
link: https://github.com/FlorianPALVADEAU/MeetWithFlorian
scene: monitor
---
Visitors are talking to an AI, not to a human and not to Florian himself. It is a bot, an artificial intelligence that speaks for him in the first person, from notes about his background. It can make mistakes. To talk to the real Florian, a visitor uses the contact form.

## How it works
Florian built it with Python, FastAPI and Next.js, on Vercel, and the 3D office with three.js. The suggested questions get answers that Florian approved, without any language model. The other messages go to a language model on Amazon Bedrock, in the European Union, and its replies are checked against these notes. The conversation is kept in a temporary database, never archived, and deleted after 30 minutes without activity.
