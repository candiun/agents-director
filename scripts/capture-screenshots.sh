#!/bin/bash
set -euo pipefail

usage() {
  cat <<'HELP'
Usage: bash scripts/capture-screenshots.sh

Guided capture of the six README views from the real macOS desktop app.
The script creates its own example input files in a private temporary folder,
then asks you to arrange each view and select the app window with macOS's
screenshot tool. Nothing is written to the repository or published.

Before starting:
  1. Log in graphically as a dedicated macOS demo user. Use this account only
     for public demo content. It must have its own login keychain and no
     personal app data or accounts.
     A changed HOME or a different app bundle ID is not sufficient: provider
     credentials also live in the login keychain.
  2. Put a copy of this checkout in that account and launch a macOS Agents
     Director build matching the source being documented. Do not copy your
     normal account's application data or keychain. Relaunch the app to start
     the Playground with an empty session list.
  3. Enable Screen Recording for the terminal/screenshot tool if macOS asks.
     Disable notifications and arrange a consistent app window size and theme.
  4. To capture responses or an AI review, configure a real provider and
     model through the app's settings. A local OpenAI-compatible model is
     preferred. If using a remote provider, all submitted example content is
     sent to it and usage may incur charges; use dedicated demo credentials,
     entered only in the app. Never capture the provider settings or a key.
     If the provider is unavailable, capture the instruction comparison
     without responses and skip the AI review. Never simulate results.

Run this from an interactive terminal in that graphical account. For each
capture, follow the displayed app instructions, return to the terminal, press
c, and click the Agents Director window when the macOS selector appears.
Choose s to skip a view, or q to finish early. Cancel the selector with Escape
to retry. Inspect every resulting PNG for private data, incorrect windows,
provider output, and visual problems before copying approved images elsewhere.
Only the app window should be selected; never capture the whole desktop.
HELP
}

if [[ ${1:-} == --help || ${1:-} == -h ]]; then
  usage
  exit 0
fi
if [[ $# != 0 ]]; then
  usage >&2
  exit 2
fi
if [[ $(uname -s) != Darwin ]]; then
  echo 'This workflow requires macOS.' >&2
  exit 1
fi
if [[ $(id -un) != "$(stat -f %Su /dev/console)" ]]; then
  echo 'Run this from the active graphical macOS account, not via sudo.' >&2
  exit 1
fi
if [[ ! -t 0 || ! -t 1 ]]; then
  echo 'Run this workflow in an interactive terminal.' >&2
  exit 1
fi

umask 077
stage=$(mktemp -d "${TMPDIR:-/tmp}/agents-director-capture.XXXXXXXX")
mkdir "$stage/inputs" "$stage/captures"

cat > "$stage/inputs/AGENTS.md" <<'EOF'
# Project instructions

## Working approach

Understand the requested change before editing. Keep changes focused and follow existing project conventions.

## Implementation

Use clear names and keep behavior easy to trace. Preserve existing interfaces unless the task requires changing them.

## Handoff

Describe the change and any checks that were not run. Call out risks that need a human decision.
EOF

cat > "$stage/inputs/review-guide.md" <<'EOF'
# Review guide

## Review for correctness

- Trace unusual and empty inputs through the code.
- Explain the observable effect of each finding.
- Prefer the smallest change that addresses the cause.

## Verify changes

- Exercise important boundaries and error paths.
- Report checks that could not be run and why.
EOF

cat > "$stage/inputs/instructions-a.md" <<'EOF'
# Code review instructions

## Goal

Review the supplied code for functional defects.

## Findings

Report substantiated defects and suggest a concise correction.

## Verification

Describe focused checks for the proposed change.
EOF

cat > "$stage/inputs/instructions-b.md" <<'EOF'
# Code review instructions

## Goal

Review the supplied code for functional defects and boundary cases.

## Findings

For each defect, identify the input, observed behavior and supporting evidence. Do not invent requirements.

## Verification

Suggest focused checks for normal inputs, boundaries and error paths.
EOF

cat > "$stage/inputs/average.ts" <<'EOF'
export function average(values: number[]): number {
  const total = values.reduce((sum, value) => sum + value, 0);
  return total / values.length;
}
EOF

cat <<EOF

Private working folder: $stage
Example files:          $stage/inputs
Screenshots:            $stage/captures

Use only these example files in the app. In a macOS file chooser, press
Shift-Command-G and enter the displayed input path to navigate to the files.
If first-launch guidance appears, dismiss it or choose Open an existing file.
EOF

capture() {
  local name=$1 choice target="$stage/captures/$1.png"
  while true; do
    printf '\n%s: [c]apture, [s]kip, [q]uit: ' "$name"
    if ! IFS= read -r choice; then
      echo 'Input closed; stopping.' >&2
      return 1
    fi
    case "$choice" in
      c|C)
        echo 'Click the Agents Director window in the macOS window selector.'
        if /usr/sbin/screencapture -i -w -o -x "$target" && [[ -s "$target" ]]; then
          echo "Saved $target; review it before publishing."
          return 0
        fi
        rm -f -- "$target"
        echo 'Capture was canceled or failed. Check Screen Recording permission and retry or skip.' >&2
        ;;
      s|S) echo "Skipped $name."; return 0 ;;
      q|Q) return 1 ;;
      *) echo 'Enter c, s, or q.' ;;
    esac
  done
}

cat <<'EOF'

1. REFERENCE PANE
In the app, open inputs/AGENTS.md with Command-O. Open the reference pane
(book icon or Control-]), choose Open file > Local file, and open
inputs/review-guide.md. Show the rendered reference beside the editable file.
EOF
capture reference-pane || exit 0

cat <<'EOF'

2. REFERENCE INSERTION
In the reference pane, click the grip beside the "Review for correctness"
heading (or its Insert into destination action). Leave the insertion-point
choices visible in the editor; do not insert the passage yet.
EOF
capture reference-insertion || exit 0

cat <<'EOF'

3. PLAYGROUND HOME
Cancel insertion with Escape. Open Playground from the app sidebar and close
any introduction. Leave the welcome screen visible, before creating a session.
EOF
capture playground-home || exit 0

cat <<'EOF'

4. PLAYGROUND COMPARISON
Choose New Playground. For candidates A and B, choose the example files
inputs/instructions-a.md and inputs/instructions-b.md. Under Shared context,
add inputs/average.ts and ensure it is checked. Enter this task:

  Review average for empty input and non-finite values. Explain the observable
  behavior, suggest a correction, and propose focused checks. Do not edit files.

Show the Instructions tab in both panes. To show actual responses instead,
select a real provider, choose Compare, and wait for both responses to
complete; then show each Response tab. If either response fails, leave the
instructions visible rather than fabricating output.
EOF
capture playground-comparison || exit 0

cat <<'EOF'

5. PLAYGROUND DIFF
With the same A and B instruction files loaded, click "Diff instructions A and
B" in the Playground toolbar. Show the highlighted instruction differences.
This view does not require a provider or a completed comparison.
EOF
capture playground-diff || exit 0

cat <<'EOF'

6. AI ASSISTANT
Return to the editable inputs/AGENTS.md document. Close the reference pane and
open the AI Assistant (sparkles icon). Select a real provider and "Improve
instructions", then submit this request:

  Clarify the wording while preserving the requirements and headings.

Wait for the app's reviewable proposal and show it beside the document. If no
provider is available or generation fails, skip; do not simulate a proposal.
EOF
capture ai-assistant || exit 0

cat <<EOF

Capture session finished. Files remain in $stage/captures.
Review the images individually before copying approved files into the README
screenshot directory. Skipped or canceled views were not generated. The working
folder is not removed automatically; remove it when no longer needed.
EOF
