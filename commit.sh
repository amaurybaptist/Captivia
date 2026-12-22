#!/bin/bash
# commit.sh "<message>" (depuis un worktree, index déjà prêt)
git -c user.name="amaurybaptist" -c user.email="amaurybaptistecole@gmail.com" commit -q -m "$1

Co-authored-by: Amaury Baptist <amaurybaptistecole@gmail.com>" && git log --oneline -1
