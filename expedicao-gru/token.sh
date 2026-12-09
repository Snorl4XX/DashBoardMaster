#!/usr/bin/env bash
# Expedição GRU — cola um AuthToken do JMS só para este app (não aparece na tela).
# Sem ele, o app usa o mesmo token do Monitor de Recebimento (o que você atualiza na página /recebimento/token).
#
# Uso (no servidor, dentro da pasta expedicao-gru):   bash token.sh
set -uo pipefail
cd "$(dirname "$0")"
node expedicao.js token </dev/tty && node expedicao.js testar
