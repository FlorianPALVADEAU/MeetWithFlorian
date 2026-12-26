---
title: "JCDecaux"
title_fr: "JCDecaux"
scene: monitor
---
Florian works at JCDecaux in Plaisir, France: it is his current job. He has been a software engineer in IT industrialisation there since September 2025, after two years as an apprentice. Solutions covering over 10 operational entities (over 30 countries) and over 20,000 yearly operations. Works in English with teams in 13 countries: he collaborates with them, he does not manage them. Over 15 complex problems solved in under a year.

## Technical work
Automation of internal IT processes (React, NestJS, PostgreSQL, Redis, BullMQ, AWS, Kubernetes) with a hexagonal architecture. AI-augmented development environment: multi-agent, Agent Skills. Unit, integration and end-to-end tests in CI/CD. LDAP / Active Directory synchronisation and an Azure AD SSO proof of concept.

## Apprenticeship (September 2023 to August 2025)
He joined JCDecaux as an apprentice, alongside his Master's degree at IIM La Défense.

## His two applications
Over 1,000 employees use them daily. He took part in their design, development and deployment: monorepo microservices, containers, CI/CD. Their names and the internal security processes are confidential.

## First application: automation for IT teams
It automates processes that come back all the time for IT teams: Active Directory, Kubernetes environments, servers, DNS, Office 365. Florian has designed, developed and maintained it almost alone for three years. He also handles the relationship with its internal clients, their feedback and the evolution of the software. The codebase exceeds 300,000 lines of code.

## Second application: rebuilding the IT asset database in three weeks
An internal CMDB, the reference for all IT assets: teams search, create and edit them there. The previous version was about 15 years old, hard to maintain and so slow that some requests took several minutes. Florian rebuilt it with his tech lead and another team member; he did not lead that team. The deadline was one month: they kept the existing core, too big to redo in that time, and focused on the real pain point, the interface. Heavy calculations moved to scheduled batches, ready-made results are stored in a cache, and pages are rendered on the server. It took three weeks, and users now browse it without waiting.

## A hard technical problem: database migration
Situation: data had to move to another database. Action: Florian's team made backups, set up the databases and migrated the data to the new one without switching off the old one, then ran A/B testing. Once everything was confirmed to work, the old database was decommissioned. Result: everything went smoothly and nobody noticed.
