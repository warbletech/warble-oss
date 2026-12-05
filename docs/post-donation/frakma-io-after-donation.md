<!--
  DRAFT, DO NOT PUBLISH.
  This describes the world AFTER the FRAKMA community edition (final name undecided) has been accepted and donated to
  the LF AI & Data Foundation (the planned home per the 2026-11-23 decision; not final) at [[Sandbox]] stage. That has NOT happened. Nothing here is a claim about today.
  This directory is not part of the deployed site image. Do not copy any of
  this text into a live page until every item in the "Publish gate" below is
  true and a human has confirmed it in writing.
-->

# frakma.io: copy for AFTER the FRAKMA community edition (final name undecided) is accepted by LF AI & Data (DRAFT)

## Publish gate (all must be true, then re-check each claim)

- [ ] the LF AI & Data Foundation (the planned home per the 2026-11-23 decision; not final) at [[Sandbox]] stage has formally **accepted** the project (vote recorded publicly) and announced it.
- [ ] The contribution agreement is **signed** and trademark, domain and account transfers are complete or scheduled with the foundation.
- [ ] The final project name is cleared and signed off by the owner and the foundation.
- [ ] Governance has been replaced by the foundation's charter and the foundation's code of conduct is recorded.
- [ ] Funding route is live (see "Where funding goes") and the foundation has approved the wording.
- [ ] Avinash Patil has approved this copy in writing.

Placeholders in `[[BRACKETS]]` must be filled with verified facts. If a bracket cannot be filled, delete the sentence.

## Status banner (replaces the current "planned"/"draft" wording)

> [[PROJECT NAME]] is a [[STAGE]] project of the LF AI & Data Foundation (the planned home per the 2026-11-23 decision; not final) at [[Sandbox]] stage. [[Link to the foundation's project page]].

## Neutral governance

[[PROJECT NAME]] is governed by its [[Technical Steering Committee / Technical Charter]] under the LF AI & Data Foundation (the planned home per the 2026-11-23 decision; not final) at [[Sandbox]] stage, not by any one company. Maintainers are listed with their employers in [[MAINTAINERS.md link]]; no single employer holds a majority of any decision-making group. Decisions are made in public issues, pull requests and RFCs. The code is licensed under the [[verified licence, e.g. Apache-2.0]]. The foundation's code of conduct applies.

## Foundation hosting

The project's trademarks, domain names and accounts are held by [[foundation legal entity]] on behalf of the community. Warble Cloud remains a contributor and [[its role, as confirmed by the foundation]]. Commercial products built on the project, such as [[commercial product names]], are separate products with their own terms and are not part of the project.

## How to contribute

1. Read [[CONTRIBUTING.md link]] and the [[GOVERNANCE.md / charter link]].
2. Sign off every commit with the Developer Certificate of Origin (`git commit -s`). There is no CLA.
3. Pick a `good first issue` or `help wanted` item, or join [[community channel and meeting links]].
4. Become a maintainer through the public ladder: sustained contributions, nomination, lazy consensus. Employment at Warble Cloud is not required.

## Where funding goes

[[If and only if live:]] Funding is raised through [[LFX Crowdfunding project URL]]. The Linux Foundation holds and disburses the funds. Maintainers decide spending together and record it in public: [[link to spending record]]. Funds are not used for commercial Warble products.

## Trademark and neutral-name notes

- "[[PROJECT NAME]]" is a trademark held by [[foundation entity]] and used under the foundation's trademark policy: [[link]].
- Warble, FRAKMA, FRAKMA-X and other Warble Cloud product names remain trademarks of their owners and are not part of the project.
- Say "[[PROJECT NAME]], a LF AI & Data project", never "Warble's [[PROJECT NAME]]".
- Do not imply endorsement by the foundation beyond its published statement.

## Where this copy goes (when the gate is passed)

- `web/public/enterprise.html`: the sentences "The FRAKMA community edition is open source under Apache-2.0, and is planned for donation to LF AI & Data" (section subtitle and FAQ answer) become the status banner and governance paragraph above. Keep the line that FRAKMA-X is the separate commercial edition.
- The frakma.io landing page (`web/index.html` and `web/src/`): add a short "Open governance" strip linking to the foundation project page, and a "Contribute" link.
- A new `foundation.html` page (does not exist yet) may hold the full copy, created only after the gate is passed.
- Note: open PR #167 redesigns frakma.io; rebase this copy onto it before use.
- Keep the community edition and FRAKMA-X clearly separated: FRAKMA-X is a commercial product and is not donated.

