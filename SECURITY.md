# Security policy

FABRIC-FLOW handles inventory and business records, so security reports are
taken seriously.

## Supported version

Security fixes target the latest public Community Edition branch/release.

## Reporting a vulnerability

Please do **not** open a public issue containing an exploitable vulnerability,
credential, activation token, customer data or other sensitive information.
Use GitHub's private vulnerability reporting feature when available, or contact
the maintainer privately through the GitHub profile associated with this
repository.

Include:
- affected version or commit;
- steps to reproduce;
- impact;
- any suggested mitigation.

## Deployment model

The first Community Edition supports **one business per fresh deployment and
database**. Shared-database multi-company hosting is not a supported security
boundary.

Never reuse another company's D1 database, bootstrap SQL, activation token,
backup or session data.
