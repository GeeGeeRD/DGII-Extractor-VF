#!/bin/bash
# Ralph Loop Runner for DGII Extractor
# Usage: ./ralph.sh [max_iterations]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
MAX_ITERATIONS=${1:-10}

echo "==================================="
echo "  Ralph Loop - DGII Extractor"
echo "==================================="
echo "Project: $PROJECT_DIR"
echo "Max iterations: $MAX_ITERATIONS"
echo ""

cd "$PROJECT_DIR"

# Run Claude Code with ralph-loop skill
claude --skill ralph-loop:ralph-loop --max-turns "$MAX_ITERATIONS" \
  --print \
  "Execute Ralph Loop for DGII Extractor. Read scripts/ralph/prompt.md for context and scripts/ralph/prd.json for user stories. Process one story per iteration until all pass or max iterations reached."
