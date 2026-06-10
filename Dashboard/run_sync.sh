#!/bin/bash
# PetrolPrice batch refresh launcher
# Usage: run_sync.sh [batch_num]
# Fetches live prices and updates Google Sheets for specified batch

BATCH="${1:-}"  # Accept optional batch number (1-4), default to all if not specified
SCRIPT_DIR="/Users/aaronnagai/Library/Mobile Documents/com~apple~CloudDocs/PetrolPrice/Dashboard"
SCRIPT="$SCRIPT_DIR/pp-refresh.py"

if [ -z "$BATCH" ]; then
    echo "=== PetrolPrice FULL REFRESH started at $(date) ==="
else
    echo "=== PetrolPrice BATCH $BATCH refresh started at $(date) ==="
fi

# Try common Python locations (Homebrew Apple Silicon → Homebrew Intel → system)
for PYTHON in \
    /opt/homebrew/bin/python3 \
    /usr/local/bin/python3 \
    "$HOME/Library/Python/3.11/bin/python3" \
    "$HOME/Library/Python/3.12/bin/python3" \
    /usr/bin/python3; do
    if [ -x "$PYTHON" ] && "$PYTHON" -c "import gspread" 2>/dev/null; then
        echo "Using Python: $PYTHON"
        if [ -z "$BATCH" ]; then
            exec "$PYTHON" "$SCRIPT"
        else
            exec "$PYTHON" "$SCRIPT" "$BATCH"
        fi
        exit $?
    fi
done

echo "ERROR: Could not find a Python with gspread installed."
echo "Run: pip3 install gspread google-auth google-auth-oauthlib"
exit 1
