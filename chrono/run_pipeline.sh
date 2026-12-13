#!/usr/bin/env bash
# Rebuild the question bank from source. Network steps cache to .cache/, so reruns are cheap.
set -euo pipefail
cd "$(dirname "$0")"
python3 -m pipeline.fetch_seeds
python3 -m pipeline.fetch_event_seeds
python3 -m pipeline.fetch_entities
python3 -m pipeline.fetch_pageviews
python3 -m pipeline.fetch_leads
python3 -m pipeline.fetch_credits   # after build_events has run once: it reads the card kinds
python3 -m pipeline.fetch_regional  # South Asian films and TV, for their familiarity bar
python3 -m pipeline.build_events
python3 -m pipeline.generate
python3 -m checker.check_bank
python3 -m pipeline.sample_report
python3 -m pipeline.export_game
