---
title: "Ways of working and delivery"
title_fr: "Façon de travailler"
scene: monitor
---
Florian works in short sprints with regular reviews: the team ships in small steps and corrects course fast. He breaks work down, estimates and orders it, knows what ships and when, and says so as soon as it slips. Every change starts from a branch and a reviewed pull request, and tests run automatically before anything goes through.

## Architecture practices
Hexagonal architecture: business logic sits at the centre, isolated from the database and frameworks by ports and adapters, so it is easier to test and to evolve. SOLID principles. Small services deployed separately, practised in a monorepo on the JCDecaux applications.

## Collaboration
He works with international teams in English and turns needs into product.

## Pressure and stress
He handles pressure very well and is used to working when the stakes are high.

## When he is stuck on a bug
He searches the internet first, then asks his colleagues for help or for their point of view.

## A disagreement at work: his tech lead and XState
One of the main applications Florian developed at JCDecaux relies on a state machine, the heart of the product, built with the XState library. His tech lead wanted to move to the new major version, whose breaking changes meant redoing the whole engine. Florian found it too risky: possible data loss, and a long development. They used only a small part of the library, so he suggested rewriting that part in-house in a few days: no dependency about to be deprecated, and full control of the code. They compared both options in a meeting where each gave his point of view. His tech lead was convinced, and the team kept Florian's solution. What made it work: a lot of communication, and open minds on both sides.
