# Problem Statement

## The Reality of Modern Production Incidents

When a critical production workflow (such as payment checkout or authentication) degrades, failure signals rarely point cleanly to a single source:
- **Edge vs. Core Ambiguity:** Edge gateways emit HTTP 429/502 while upstream services remain healthy.
- **Coincidental Red Herrings:** A harmless frontend deployment lands minutes before a background worker triggers database lock saturation.
- **Silent Configuration Drift:** Environment variables or JWKS signing key rotations break production authentication even though databases and hosts report healthy.
- **Adversarial & Noisy Telemetry:** User-controlled headers or logs can embed prompt-injection payloads or sensitive tokens.

## Why Existing Workflows & Generic AI Assistants Fail

1. **Conventional Dashboards:** Alert on symptoms (latency spikes, 5xx rates) without tracing causal dependencies, reconciling contradictions, or validating fixes.
2. **Manual On-Call Triage:** Forces SREs to jump across logs, deployment histories, database lock views, HTTP probes, and Markdown runbooks under outage pressure.
3. **Generic AI Chatbots:** Hallucinate plausible-sounding root causes without running diagnostic tools, invent non-existent log IDs or URLs, ignore missing evidence, absorb unverified guesses into future memory, and lack human approval gates, dry-run validation, or rollback guarantees.

## Target Users

- **Site Reliability Engineers (SREs)** and **On-Call Platform Engineers** triaging multi-service outages.
- **DevOps & Backend Engineering Teams** seeking explainable, auditable, and human-controlled AI triage assistance.
