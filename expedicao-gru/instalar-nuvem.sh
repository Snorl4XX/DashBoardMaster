#!/usr/bin/env bash
# Expedição GRU — instalação no servidor da Oracle (Ubuntu), no mesmo servidor do Controle de Pátio e do Monitor.
# Passo a passo completo: LEIA-ME.txt.
#
# Uso (no servidor, dentro da pasta expedicao-gru):   bash instalar-nuvem.sh
#
# O que faz (pode rodar de novo quantas vezes quiser — não apaga nada):
#   1. fuso horário de São Paulo;
#   2. confere o Node.js 22 (o mesmo do Monitor/Pátio; instala se faltar);
#   3. pede o link da planilha, a chave do Google e o token do JMS (se ainda não tiver) e testa;
#   4. agendamento do sistema "expedicao-gru": a cada minuto ele confere se é hora de atualizar (Troncal :05/:35,
#      Secundária :20/:50) ou se alguém pediu pelo menu da planilha. NÃO fica ligado o tempo todo: liga, atualiza e desliga.
set -euo pipefail
cd "$(dirname "$0")"
APP="$(pwd)"
USER_NAME="$(id -un)"
SERVICE=expedicao-gru

say() { printf '\n\033[1;31m==> %s\033[0m\n' "$*"; }

[ -f "$APP/expedicao.js" ] && [ -f "$APP/gs/Central.gs" ] || { echo "Não achei os arquivos (expedicao.js, gs/Central.gs) em $APP. Extraia o ZIP inteiro e rode de dentro da pasta expedicao-gru."; exit 1; }
command -v apt-get >/dev/null 2>&1 || { echo "Este instalador é para Ubuntu/Debian (apt-get)."; exit 1; }
[ "$USER_NAME" != "root" ] || { echo "Rode como o usuário normal do servidor (ex.: ubuntu), não como root."; exit 1; }

say "1/4 Fuso horário de São Paulo"
sudo timedatectl set-timezone America/Sao_Paulo || echo "(não deu para trocar o fuso; o app usa São Paulo de qualquer jeito)"

say "2/4 Node.js 22"
node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; }
if ! node_ok; then
  sudo apt-get update -y
  sudo apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node_ok || { echo "Não foi possível instalar o Node.js 22.13+. Veja https://nodejs.org"; exit 1; }
echo "Node.js $(node -v)"
mkdir -p dados && chmod 700 dados

say "3/4 Planilha, chave do Google e token do JMS"
if [ -f config.json ] && [ -f dados/google.json ] && node -e "process.exit(require('./lib/config').carregarConfig().planilhaId?0:1)"; then
  echo "Já configurado (para trocar: bash configurar.sh)."
else
  node expedicao.js configurar </dev/tty
fi
node expedicao.js testar || echo ">>> O teste deu erro: corrija o que apareceu acima e rode: bash configurar.sh (o agendamento será instalado mesmo assim)."

say "4/4 Agendamento ($SERVICE, a cada minuto)"
sudo tee /etc/systemd/system/$SERVICE.service >/dev/null <<UNIT
[Unit]
Description=J&T Expedição GRU — atualiza a planilha (Troncal e Secundária) sem o limite do Apps Script
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$USER_NAME
WorkingDirectory=$APP
Environment=TZ=America/Sao_Paulo
ExecStart=$(command -v node) expedicao.js ciclo
Nice=10
TimeoutStartSec=30min
MemoryMax=600M
UNIT
sudo tee /etc/systemd/system/$SERVICE.timer >/dev/null <<UNIT
[Unit]
Description=J&T Expedição GRU — confere a cada minuto se é hora de atualizar

[Timer]
OnCalendar=*-*-* *:*:00
AccuracySec=5s
Persistent=false

[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now $SERVICE.timer >/dev/null 2>&1
systemctl list-timers $SERVICE.timer --no-pager | head -3 || true

say "Pronto"
cat <<FIM
O servidor atualiza a planilha sozinho: Troncal às :05 e :35, Secundária às :20 e :50 (mude em config.json).
A primeira atualização acontece no próximo minuto. Acompanhe com:
    sudo journalctl -u $SERVICE -f          (Ctrl+C sai)
    node expedicao.js status

FALTA UMA COISA NA PLANILHA (uma vez só) — veja o passo 6 do LEIA-ME.txt:
    Extensões > Apps Script > + > Script > nome "Servidor" > cole o arquivo apps-script/Servidor.gs > Salvar >
    escolha a função instalarServidorGRU > Executar.
    Isso desliga o automático do Apps Script (é o que gastava a cota) e cria o menu 🖥️ SERVIDOR ORACLE.

Comandos úteis:
    node expedicao.js rodar tudo                     atualizar agora pelo terminal
    sudo systemctl stop $SERVICE.timer               pausar o automático (start para voltar)
    bash token.sh                                    token do JMS só para este app (sem ele, usa o do Monitor)
FIM
