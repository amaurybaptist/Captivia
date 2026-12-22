#!/bin/bash
# setup.sh <lot> <NN> <branche distante> : prépare une machine neuve (base, dépendances, espace de travail du lot). À lancer depuis le dépôt cloné.
set -e; S=/tmp/claude-0/s/846822313995/scratchpad; L=$1; REPO=$(git rev-parse --show-toplevel); K=$(cd "$(dirname "$0")" && pwd)
mkdir -p $S/{lots,locks,logs,shots2,mail,live/media}; cp $K/{heavy,dev,commit.sh,shot.mjs,smtp.js} $S/; cp $K/BRIEF.md $S/lots/; cp $K/FINIR.md $S/lots/; chmod +x $S/heavy $S/dev $S/commit.sh; echo $2 > $S/lots/$L.port
cd $REPO; git fetch -q origin travail/base "$3"; git branch -f work/base origin/travail/base
[ -d $S/lots/$L ] || git worktree add -q -B lot/$L $S/lots/$L "origin/$3"
(pg_lsclusters | grep -q "16 main.*online") || pg_ctlcluster 16 main start; sleep 2
su postgres -c "psql -qtc \"select 1 from pg_roles where rolname='captivia'\"" | grep -q 1 || su postgres -c "psql -qc \"create role captivia superuser login password 'captivia'\""
W=$S/lots/$L
(cd $W/backend && npm ci --no-audit --no-fund > $S/logs/be.log 2>&1 && npx prisma generate >> $S/logs/be.log 2>&1) & P1=$!
(cd $W/frontend && npm ci --no-audit --no-fund > $S/logs/fe.log 2>&1) & P2=$!
wait $P1 || { tail -20 $S/logs/be.log; exit 1; }; wait $P2 || { tail -20 $S/logs/fe.log; exit 1; }
export PGPASSWORD=captivia; T='postgresql://captivia:captivia@localhost:5432/captivia_tpl?schema=public'
if ! psql -h localhost -U captivia -lqt | grep -q captivia_tpl; then createdb -h localhost -U captivia captivia_tpl
  (cd $W/backend && export DATABASE_URL="$T" JWT_SECRET=ci-test-secret-at-least-16-chars-long && npx prisma migrate deploy > $S/logs/migrate.log 2>&1 && npx prisma db seed > $S/logs/seed.log 2>&1) || { tail -20 $S/logs/migrate.log $S/logs/seed.log; exit 1; }; fi
for d in captivia_lot_$L captivia_test_$L; do psql -h localhost -U captivia -lqt | grep -q " $d " || createdb -h localhost -U captivia -T captivia_tpl $d; done
[ -f $S/wt.env ] || { (cd $W/backend && node -e 'const k=require("web-push").generateVAPIDKeys();console.log("VAPID_PUBLIC_KEY="+k.publicKey+"\nVAPID_PRIVATE_KEY="+k.privateKey)'); cat <<E
VAPID_SUBJECT=mailto:test@example.test
DATABASE_URL=x
JWT_SECRET=$(openssl rand -hex 24)
PORT=3101
CORS_ORIGIN=x
FRONTEND_URL=x
PUBLIC_WEB_URL=x
MAIL_HOST=127.0.0.1
MAIL_PORT=2525
MAIL_FROM=Captivia <noreply@example.test>
MAIL_REQUIRE_TLS=false
COMMUNITY_ENABLED=true
MEDIA_DRIVER=local
MEDIA_LOCAL_DIR=$S/live/media
MEDIA_PUBLIC_BASE_URL=http://localhost:31$2
REMINDERS_ENABLED=true
TRUST_PROXY=true
E
} > $S/wt.env
cd $S && (ss -ltn | grep -q :2525 || setsid node smtp.js > $S/logs/smtp.log 2>&1 < /dev/null &)
echo "prêt : $W (branche lot/$L), bases captivia_lot_$L et captivia_test_$L"
