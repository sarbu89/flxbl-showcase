#!/bin/bash
cd /Users/marko/Developer/flxbl-monolith
KEY=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/flxbl-probe/secrets/alpha.json","utf8")).apiKey)')
TENANT=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/flxbl-probe/secrets/alpha.json","utf8")).tenantId)')
JWT=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/flxbl-probe/secrets/alpha.json","utf8")).jwt)')
TOK=/tmp/flxbl-probe/secrets/alpha.tokens.json
run() { label="$1"; shift; echo; echo "=== $label"; out=$("$@" 2>&1); code=$?; echo "exit=$code"; echo "$out" | head -c 1400; echo; }
export FLXBL_INSTANCE_URL=http://localhost:3001
export FLXBL_TOKEN_PATH=$TOK
unset FLXBL_API_KEY
run "A installed whoami JWT (FLXBL_TOKEN_PATH)" flxbl whoami --json
run "B installed whoami API key only" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl whoami --json
run "C workspace whoami JWT via FLXBL_* env" env SCHEMAPOD_INSTANCE_URL=http://localhost:3001 SCHEMAPOD_TOKEN_PATH=$TOK node packages/cli/bin/schemapod whoami --json
run "C2 workspace whoami JWT via SCHEMAPOD_* env" env -u FLXBL_TOKEN_PATH SCHEMAPOD_INSTANCE_URL=http://localhost:3001 SCHEMAPOD_TOKEN_PATH=$TOK node packages/cli/bin/schemapod whoami --json
run "D workspace whoami API key only FLXBL_* env" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" SCHEMAPOD_INSTANCE_URL=http://localhost:3001 node packages/cli/bin/schemapod whoami --json
run "E workspace whoami API key only SCHEMAPOD_* env" env -u FLXBL_TOKEN_PATH -u SCHEMAPOD_TOKEN_PATH SCHEMAPOD_INSTANCE_URL=http://localhost:3001 SCHEMAPOD_API_KEY="$KEY" SCHEMAPOD_TOKEN_PATH=/tmp/flxbl-probe/secrets/nonexistent.tokens.json node packages/cli/bin/schemapod whoami --json
run "F installed context --json" flxbl context --json
run "G installed schema show --format json (deprecated?)" flxbl schema show --format json
run "H installed schema show --json" flxbl schema show --json
run "I installed schema versions --json" flxbl schema versions --json
run "J unknown command exit code" flxbl definitely-not-a-command
run "K whoami with missing token store" env FLXBL_TOKEN_PATH=/tmp/flxbl-probe/secrets/nope.tokens.json flxbl whoami --json
run "L login --email non-TTY" env FLXBL_TOKEN_PATH=/tmp/flxbl-probe/secrets/login-email-test.tokens.json flxbl login --email </dev/null
run "M login --api-key (data-plane key) non-TTY" env FLXBL_TOKEN_PATH=/tmp/flxbl-probe/secrets/login-apikey-test.tokens.json flxbl login --api-key "$KEY"
run "N installed --version" flxbl --version
run "O workspace --version" node packages/cli/bin/schemapod --version
