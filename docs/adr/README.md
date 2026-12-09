# Architecture decision records

Each record explains one design decision: the context, what was decided, what follows from it and what else was considered. Records are numbered and never renumbered. When a decision changes, add a new record and set the old one's status to "Superseded by ADR NNNN".

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-blog-subdomain.md) | Serve the blog from blog.ankitraj.cloud | Accepted |
| [0002](0002-contact-via-ses-no-third-party-scripts.md) | Send the contact form only through /api/contact and load no third-party scripts | Accepted |

New records use the same headings as 0001: Status and Date, then Context, Decision, Consequences and Alternatives considered. The feature-release skill asks for one whenever a `feat` changes the architecture.
