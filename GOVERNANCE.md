# Governance

This file describes how decisions are made in **warble-oss**. It follows the shared
Warble open-community rules in
[`warbletech/community` GOVERNANCE.md](https://github.com/warbletech/community/blob/main/GOVERNANCE.md)
(roles, lazy consensus, RFC path) and adds the points below.

> **Status: interim.** This project is stewarded by Warble Cloud today. It is
> **not** hosted by any foundation, and no donation or acceptance has
> happened. If that changes, this file will be replaced by the foundation's
> governance and technical charter.

## Roles and contributor ladder

Member, then Contributor, then Maintainer, then Emeritus, as defined in the
community governance document. Nobody needs to be employed by Warble Cloud or
ChirpStack to move up the ladder. Moves are decided in public.

## Decisions

- Day to day: maintainers of this repository, by lazy consensus on issues and PRs.
- Larger or cross-repo changes: an RFC in
  [`warbletech/community/rfcs`](https://github.com/warbletech/community/tree/main/rfcs).
- Decisions and their reasons are recorded in public issues, PRs or RFCs, not in private channels.

## Maintainer neutrality

Maintainers employed by the same company must not hold a majority of any
decision-making group. Affiliations are listed in [MAINTAINERS.md](MAINTAINERS.md).
(Some Warble repos use a stricter one-third cap; the project will pick one rule
and apply it everywhere.)

## Contributions

All commits carry a Developer Certificate of Origin sign-off
(`Signed-off-by:`), see [CONTRIBUTING.md](CONTRIBUTING.md). There is no CLA.

## Conduct and security

[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies in all project spaces.
Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).


## Separation from commercial products

This repository's in-scope open-source project is the WarbleApp operator and CRD (and the community-edition material that supports it). Commercial products and hosted services sold by Warblecloud, LLC — including FRAKMA-X and other Warble Cloud offerings — are **not** part of this project, are not governed by this document, and are not proposed to a foundation.

Project decisions are made in public issues and pull requests in this repository. Roadmap items for commercial products do not belong here. Maintainers who work for Warblecloud, LLC act on this project in their capacity as open-source maintainers; employment by Warblecloud, LLC is not a requirement to contribute or to become a maintainer.

Trademarks, domains, and accounts for the open-source project would transfer to the Linux Foundation only if an application is accepted and a Contribution Agreement is signed. Until then this project is not a CNCF or LF project, and nothing has been donated or accepted.

## Changing this document

Open a PR. It needs approval from a majority of the maintainers listed in
[MAINTAINERS.md](MAINTAINERS.md), and at least one approver who is not
employed by the same company as the author, once such a maintainer exists.
