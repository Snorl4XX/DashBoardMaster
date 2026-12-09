#!/usr/bin/env bash
# Expedição GRU — grava no servidor o link da planilha, a chave da conta de serviço do Google e (se precisar) o token do JMS.
# A chave fica em dados/google.json, que só o seu usuário lê. Enter vazio = mantém o que já está gravado.
#
# Uso (no servidor, dentro da pasta expedicao-gru):   bash configurar.sh
set -uo pipefail
cd "$(dirname "$0")"
node expedicao.js configurar </dev/tty && node expedicao.js testar
