# GitHub portfolio and deployment readiness

## Current release state

The five-module **local development MVP is functional**. This is not approval to publish the repository, expose its services publicly, or onboard real customer records.

This folder is documentation only. It intentionally does not overwrite the root README, publish files, change environment variables, edit existing workflows or configure deployment.

## Before any public GitHub release

- [ ] Review the actual complete repository including the root README and all integration files.
- [ ] Review tracked paths and full Git history for environment files, API secrets, database credentials, service-role keys, n8n exports, private project identifiers, certificate material and personal information.
- [ ] Inspect workflow exports for saved/pinned execution data, sample customer details, credentials/IDs, hardcoded URLs and private project references.
- [ ] Verify ignore rules for local secrets, databases, virtual environments, node_modules, build outputs and copied downloads.
- [ ] Confirm no confidential internship material, real customer data, private account screenshots, or third-party assets lacking permission are included.
- [ ] Review source licensing/dependency notices and choose an appropriate license only when authorized.
- [ ] Sanitize screenshots and replace any private data with fictional values; preserve actual demo outcomes, don't fabricate performance benchmarks.
- [ ] Prepare a complete public-safe reproducibility guide and example config with placeholders. The incremental integration files may not include all foundation migrations/workflows.
- [ ] Rotate any secret found in an exposed or committed history. Removing it from the latest file alone is insufficient.
- [ ] Prefer a reviewed clean public export/repository with no private history if provenance is uncertain. Retain the original private local repo.
- [ ] Review the public-ready file set before publishing. No push, repo visibility change or upload should happen as part of the documentation install.

## Local read-only inventory check

Commands list paths only; they do not print file contents. They are a first pass, not a secret scanner or a release guarantee. Keep output private if it contains identifying filenames.

```powershell
cd "$env:USERPROFILE\NexusAI"
git status --short
git ls-files | Where-Object { $_ -match '(^|/)\.env($|\.)|\.pem$|\.key$|\.pfx$|\.p12$|\.db$|\.sqlite' }
git log --all --pretty=format: --name-only | Sort-Object -Unique | Where-Object { $_ -match '(^|/)\.env($|\.)|\.pem$|\.key$|\.pfx$|\.p12$|\.db$|\.sqlite' }
```

Do not run destructive history rewrites, publish, or remove files solely because they match this broad filename check. An ignored file may still exist in old commits. Some matched files may be harmless examples; secrets can also exist in ordinary source files. A fuller local review is required.

## Before external deployment

- [ ] Explicit tenant/workspace authorization with per-identity write roles and auditable user identity.
- [ ] Review all API authorization and RLS policies; independently test cross-user and cross-tenant denial.
- [ ] Ensure n8n admin/editor and database credentials stay private; lock down webhook access and keep Ollama private.
- [ ] Configure production reverse proxy, HTTPS, secure session/request handling, bounded resource use and network restrictions.
- [ ] Establish secret management, rotation, backup and restore, audit retention and operational monitoring.
- [ ] Clarify service limits, hosting costs and model hardware. A workstation-local model does not automatically run when only the frontend is hosted.
- [ ] Test failure handling, concurrent writes, session expiry, prompt injection, untrusted documents and model output validation.
- [ ] Decide whether the older workflow-based AI Chat remains enabled, and review its capabilities independently.
- [ ] Keep customer-related outbound actions human-confirmed and do not enable message/refund automation without a separate workflow and permission review.
- [ ] Conduct privacy and security review before using real records.

## Portfolio presentation

A good public demo shows the problem, data architecture, five modules, multi-service routing, exact cited policy response, manual quotation/ticket controls and an unsupported mutation response. Present the 113 automated contract tests accurately. Do not describe the system as production-hardened, fully autonomous or deployed unless those milestones are independently achieved.
