# Launch checklist (M6)

For the maintainer. Nothing here is posted, submitted or changed in the repository settings automatically: each step
is done by hand by Gerald (or by Hermes on his go). Not part of the public docs site (`srcExclude` in
`docs/.vitepress/config.ts`).

Prepared 2026-11-28. Rules of other sites were checked that day; check them again right before submitting.

## 1. Before announcing anything

- [ ] **Release with demo mode.** Merge the release-please PR after M6 so `latest`/`0.3` contain `HOMEGANTRY_DEMO`
      (the README quick start uses `:main` for the demo until then; switch it to `:latest` or `:0.3` afterwards,
      together with `examples/compose.demo.yaml` and `docs/guide/demo.md`).
- [ ] **Release notes current:** the GitHub release for that version shows the changelog and the two SBOM files
      (`gh release view vX.Y.Z -R geraldvd/homegantry`).
- [ ] **Docs readable by the public.** `homegantry.com` currently asks for a sign-in, so its pages are not public.
      Decide at the gate (see DECISIONS, "Public docs site"): publish the VitePress build (GitHub Pages or the
      current host made public), then optionally point README links back to the site. Until then the README links to
      the Markdown files in the repository, which work.
- [ ] **Public demo running** (optional but recommended): `examples/compose.demo.yaml` behind a reverse proxy with
      TLS, as in [Hosting a public demo](../guide/demo.md#hosting-a-public-demo). Then replace "_Public demo: coming
      soon._" in the README with the link, and use it as `demo_url` on awesome-selfhosted.
- [ ] **Docs links working:** `npm run docs:build` is green (dead links fail the build); click through the README
      links on GitHub once.
- [ ] **Issue templates OK:** bug report, feature request and missing service open correctly from
      <https://github.com/geraldvd/homegantry/issues/new/choose>; private vulnerability reporting is enabled on the
      Security tab (SECURITY.md links to it).
- [ ] **No private details anywhere:** demo data, screenshots and docs use only `example.com` and `192.168.1.x`.

## 2. Repository settings (GitHub → Settings / About)

**Description** (max. 350 characters on GitHub):

> Homelab dashboard that builds itself from your running Docker containers: recognises 200+ services, Traefik links
> and exposure badges, health checks. No YAML to maintain, read-only by default.

**Website:** the public docs site once it is up (else leave empty or link the demo).

**Topics** (lower case, max. 20):

`homelab`, `dashboard`, `docker`, `selfhosted`, `self-hosted`, `traefik`, `homelab-dashboard`, `service-discovery`,
`docker-compose`, `startpage`, `typescript`, `react`, `express`, `health-check`

**Social preview image** (Settings → General → Social preview; 1280 × 640 px recommended, PNG/JPG under 1 MB):
crop `docs/public/demo-desktop.png` (1440 × 900) to 1280 × 640 from the top, or place it on a dark background with
the name and the one-line pitch. It is a repository setting, not a file in the repo; uploading it is a manual step.

## 3. r/selfhosted post (draft for Gerald to post)

Check the subreddit rules first (<https://www.reddit.com/r/selfhosted/about/rules/>): we could not read them
automatically. In particular: required flair, any day or thread for new projects or self-promotion, and whether the
use of AI in development must be disclosed. HomeGantry is built largely by AI coding agents under human direction
(docs/MISSION.md); the draft says so openly either way. Post from your own account, stay to answer questions.

**Title:**

> HomeGantry: a Docker homelab dashboard that builds itself from your running containers (no YAML)

**Body:**

> I got tired of keeping a dashboard's YAML in sync with what actually runs in my lab, so I built HomeGantry. It
> reads your Docker containers (and optionally Traefik) and builds the dashboard itself:
>
> - recognises 200+ self-hosted apps by their image (name, icon, category), no labels needed
> - takes links from your Traefik routers or the Traefik API, which also finds non-Docker things like a NAS or
>   Proxmox behind Traefik
> - shows whether each service is **public, behind SSO or private**, from its Traefik middlewares
> - HTTP health checks, one clear status per card
> - search with `/`, keyboard navigation, grouping by category / stack / host, works on a phone
> - reads `homepage.*` labels, so you can run it next to Homepage and compare
>
> It is read-only by default (editing needs an admin token or your forward-auth header), never starts or stops
> containers, never returns env vars or secret-looking labels through its API, and works behind a read-only socket
> proxy. One container, MIT licensed, amd64 + arm64.
>
> What it does **not** do: widgets that pull data from service APIs, several Docker hosts, user accounts. If you
> want those, Homepage, Homarr or Dashy are great. There is an honest comparison in the docs.
>
> Try it without touching your lab, demo mode needs no Docker socket:
>
> `docker run --rm -p 3000:3000 -e HOMEGANTRY_DEMO=true ghcr.io/geraldvd/homegantry:latest`
>
> - GitHub: https://github.com/geraldvd/homegantry
> - Demo: <public demo link, if hosted>
> - Comparison: https://github.com/geraldvd/homegantry/blob/main/docs/guide/comparison.md
>
> Disclosure: I direct the project, but most of the code is written by AI coding agents, milestone by milestone, with
> tests and a review before every merge. It is pre-1.0 (0.x), so expect some breaking changes. Feedback and "it
> did not recognise my X" reports are very welcome, adding a service is one small YAML file.

Add one screenshot (`docs/public/demo-desktop.png`) or a short GIF from the public demo when posting.

## 4. selfh.st

- The weekly newsletter (<https://selfh.st/weekly/>) and the apps directory (<https://selfh.st/apps/>) take
  suggestions through **<https://selfh.st/submit/>** ("Submit a Project or Content", linked from
  <https://selfh.st/contact/>, checked 2026-11-28). The form is rendered with JavaScript, so its fields and
  criteria could not be checked automatically.
- Submit after the release with demo mode and after the r/selfhosted post (a link to the post and the demo helps).
  Short description: the one-line pitch above plus the GitHub link.

## 5. awesome-selfhosted

Checked on 2026-11-28 against
[awesome-selfhosted-data](https://github.com/awesome-selfhosted/awesome-selfhosted-data):
[CONTRIBUTING.md](https://github.com/awesome-selfhosted/awesome-selfhosted-data/blob/master/CONTRIBUTING.md), the
[addition template](https://github.com/awesome-selfhosted/awesome-selfhosted-data/blob/master/.github/ISSUE_TEMPLATE/addition.md)
and the [PR template](https://github.com/awesome-selfhosted/awesome-selfhosted-data/blob/master/.github/PULL_REQUEST_TEMPLATE.md).

**Earliest submit date: 2027-03-28.** Their rule: "Any software project you are adding was first released more than
4 months ago", counted from the first tagged release. HomeGantry's first release, v0.2.0, was published on
2026-11-28.

**The entry must be written by a person.** CONTRIBUTING.md says machine/LLM-generated contributions are not allowed
("will result in a ban") and asks AI agents not to write the `software/*.yml` text or the PR body a person submits.
So this checklist gives the rules and checked values only; Gerald writes the file and the PR himself (Hermes may
check the finished file against the rules).

Requirements for the entry (`software/homegantry.yml`, one entry per PR):

- [ ] File name in kebab-case.
- [ ] Required fields: `name`, `website_url`, `source_code_url`, `description`, `licenses`, `platforms`, `tags`.
      Optional: `demo_url` (only for an interactive demo, so only once the public demo runs), `depends_3rdparty`,
      `related_software_url`, `icon_url`. Do not add `stargazers_count`, `updated_at`, `archived`,
      `current_release` or `commit_history`: those are filled in by their tooling.
- [ ] `description`: at most 250 characters, sentence case, starts with a capital letter, ends with a period; avoid
      "open-source", "free" and "self-hosted"; no "A …" / "HomeGantry is …" opening.
- [ ] `licenses`: `MIT` (a valid identifier in their `licenses.yml`).
- [ ] `platforms`: from their `platforms/` list and matching what is needed to install and run it — `Docker` and
      `Nodejs` are the values that exist there.
- [ ] `tags`: `Personal Dashboards` (the first tag decides where it appears; `Monitoring & Status Pages` is a
      redirect tag and cannot be used).
- [ ] Project still actively maintained, with working installation instructions (README quick start).
- [ ] Remove comments and unused optional fields; fill in the PR template checklist (it includes "The submission was
      done by a human, not a machine/LLM").
- [ ] Expect at least about a week between approval and merge.

For the format, see an existing dashboard entry, e.g.
[`software/homepage-by-gethomepage.yml`](https://github.com/awesome-selfhosted/awesome-selfhosted-data/blob/master/software/homepage-by-gethomepage.yml).
