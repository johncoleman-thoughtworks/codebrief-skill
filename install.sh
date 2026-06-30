#!/usr/bin/env bash
# codebrief installer
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/johncoleman-thoughtworks/codebrief-skill/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/johncoleman-thoughtworks/codebrief-skill/main/install.sh | bash -s -- --project

set -euo pipefail

REPO="https://github.com/johncoleman-thoughtworks/codebrief-skill"
RAW="https://raw.githubusercontent.com/johncoleman-thoughtworks/codebrief-skill/main"
SKILL_NAME="codebrief"
PROJECT=false

for arg in "$@"; do
  case $arg in
    --project) PROJECT=true ;;
    --help)
      echo "Usage: install.sh [--project]"
      echo "  (no flag)   install to ~/.claude/skills/ (all projects)"
      echo "  --project   install to .claude/skills/   (this project only)"
      exit 0 ;;
  esac
done

if $PROJECT; then
  SKILLS_DIR=".claude/skills"
  WORKFLOWS_DIR=".claude/workflows"
  COMMANDS_DIR=".claude/commands"
  echo "Installing codebrief skill to project scope ($SKILLS_DIR)..."
else
  SKILLS_DIR="$HOME/.claude/skills"
  WORKFLOWS_DIR="$HOME/.claude/workflows"
  COMMANDS_DIR="$HOME/.claude/commands"
  echo "Installing codebrief skill to user scope ($SKILLS_DIR)..."
fi

mkdir -p "$SKILLS_DIR/$SKILL_NAME"
mkdir -p "$WORKFLOWS_DIR"

# Download skill file (single-pass analysis)
curl -fsSL "$RAW/skills/codebrief/SKILL.md" \
  -o "$SKILLS_DIR/$SKILL_NAME/SKILL.md"

# Download workflow (whole-codebase multi-agent brief)
curl -fsSL "$RAW/.claude/workflows/codebrief.js" \
  -o "$WORKFLOWS_DIR/codebrief.js"

echo ""
echo "✓ Skill installed to $SKILLS_DIR/$SKILL_NAME/"
echo "✓ Workflow installed to $WORKFLOWS_DIR/codebrief.js"
echo ""
echo "Usage in Claude Code:"
echo "  /codebrief                     # brief the current project"
echo "  /codebrief ./src               # scope to a path"
echo "  Or just ask: 'generate a code brief for this project'"
echo ""
echo "For whole-codebase briefs (multi-agent, exhaustive):"
echo "  Ask Claude: 'run the codebrief workflow on ./src'"
echo ""
echo "To also install the slash command:"
if $PROJECT; then
  echo "  mkdir -p .claude/commands"
  echo "  curl -fsSL $RAW/.claude/commands/codebrief.md -o .claude/commands/codebrief.md"
else
  echo "  mkdir -p ~/.claude/commands"
  echo "  curl -fsSL $RAW/.claude/commands/codebrief.md -o ~/.claude/commands/codebrief.md"
fi
