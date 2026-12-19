#!/bin/bash
cd /Users/marko/Developer/flxbl-monolith
KEY=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/flxbl-probe/secrets/alpha.json","utf8")).apiKey)')
TENANT=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/flxbl-probe/secrets/alpha.json","utf8")).tenantId)')
JWT=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/flxbl-probe/secrets/alpha.json","utf8")).jwt)')
TOK=/tmp/flxbl-probe/secrets/alpha.tokens.json
run() { label="$1"; shift; echo; echo "=== $label"; out=$("$@" 2>&1); code=$?; echo "exit=$code"; echo "$out" | head -c 900; echo; }
export FLXBL_INSTANCE_URL=http://localhost:3001
export FLXBL_TOKEN_PATH=$TOK
unset FLXBL_API_KEY
rm -rf /tmp/flxbl-probe/gen-installed /tmp/flxbl-probe/gen-apikey
run "P login --api-key BOGUS" env FLXBL_TOKEN_PATH=/tmp/flxbl-probe/secrets/login-bogus.tokens.json flxbl login --api-key schemapod_totally_bogus_key_value
run "Q generate JWT installed" flxbl generate --output /tmp/flxbl-probe/gen-installed --json
run "Q files" bash -c 'ls /tmp/flxbl-probe/gen-installed 2>/dev/null | head -5'
run "R generate API key only (no token)" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl generate --output /tmp/flxbl-probe/gen-apikey --json
run "S generate API key + -t tenant" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl -t "$TENANT" generate --output /tmp/flxbl-probe/gen-apikey --json
run "T graphql JWT" flxbl graphql 'query { tasks(where:{title:{startsWith:"QA1 alpha"}}){ title priority } }' --json
run "U graphql API key only" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl graphql 'query { tasks(limit:1){ title } }' --json
run "V graphql API key + -t" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl -t "$TENANT" graphql 'query { tasks(limit:1){ title } }' --json
run "W entity list API key only" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl entity list Task --limit 1 --json
run "X data Task API key only" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl data Task --limit 1 --format json
run "Y doctor JWT" flxbl doctor --json
run "Z doctor API key only" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl doctor --json
run "AA api spec --json JWT" bash -c 'flxbl api spec --json | head -c 200'
run "AB api graphql-schema API key + -t" env -u FLXBL_TOKEN_PATH FLXBL_API_KEY="$KEY" flxbl -t "$TENANT" api graphql-schema | head -c 200
run "AC schema diff (v1 same) JWT" flxbl schema diff /tmp/flxbl-probe/schema.json --json
