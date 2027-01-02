# Automação de gráfica com WhatsApp

Um pedido entra pelo WhatsApp ou pelo balcão e percorre os departamentos sem redigitação.

| Departamento | O que o sistema faz sozinho | O que continua com a equipe |
|---|---|---|
| Comercial | Orça itens do catálogo, envia, lembra e encerra orçamentos vencidos | Itens especiais e valores altos |
| Financeiro | Gera sinal e saldo, lembra o cliente, lança a conta da compra | Conferir o pagamento e dar baixa |
| Arte | Guarda o arquivo recebido, envia a prova, registra versão e aprovação | Criar e corrigir a arte |
| Compras | Calcula a falta de material e abre a solicitação | Cotar, comprar e receber |
| Produção | Reserva e baixa material, calcula o prazo, ordena a fila | Imprimir e acabar |
| Expedição | Avisa que está pronto e bloqueia a entrega com saldo em aberto | Entregar |

Etapas: orçar → enviado → sinal → arte → prova → (falta de material) → impressão →
acabamento → pronto → entregue.

## Instalar no cliente (Windows)

Entregue `Instalar-Grafica.exe` e `GUIA-DO-CLIENTE.txt`. O cliente não precisa de Python nem de
senha de administrador. Cada envio de código monta e testa o instalador numa máquina Windows
(*Actions > Instalador do Windows > Artifacts*). Para montar à mão: `instalador/montar.ps1`.

O programa instalado usa o WhatsApp simulado. Abre só no próprio computador até o gestor liberar o
uso pela rede local em *Configurações*. Para ligar o WhatsApp real, hospede o sistema como abaixo.

## Experimentar

Requer Python 3.11 ou mais novo.

```bash
python3 -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
python -m grafica usuario seu-login gestor         # pede a senha
python -m grafica servir                           # http://127.0.0.1:8000
```

No modo `simulado`, a tela **Simulador** faz o papel do celular do cliente.
Papéis: `gestor`, `comercial`, `financeiro`, `arte`, `compras`, `producao`, `expedicao`.
Para trocar uma senha, repita o comando `usuario`.

## Antes de orçar para clientes

**Todos os custos, margens, impostos e saldos iniciais são fictícios.** Ajuste custos em *Preços* e
saldos em *Estoque*. O preço é `custo / (1 - margem% - imposto%)`, com a margem sobre a venda.
Cada item mostra a memória de cálculo; compare com orçamentos antigos da gráfica.

Premissas a conferir com a gráfica: folha SRA3 (320 x 450 mm) no digital, folha 480 x 660 mm no
offset, 10 mm de margem da máquina e 3 mm de sangria. Ficam em `grafica/orcamento.py`.

## Ligar o WhatsApp oficial

1. Na Meta, crie o app com WhatsApp, cadastre o número e gere um token permanente.
2. Preencha as variáveis `WHATSAPP_*` no `.env` e use `WHATSAPP_MODO=cloud`.
3. Publique o painel com HTTPS (proxy reverso) e use `GRAFICA_HTTPS=1`.
4. Configure o webhook `https://seu-dominio/webhook` e assine o campo `messages`.
5. Cadastre os modelos abaixo, em `pt_BR`, com estes nomes e parâmetros:

| Nome | Texto sugerido |
|---|---|
| `atualizacao_pedido` | Olá, {{1}}. Há uma atualização sobre o seu atendimento na gráfica. Responda esta mensagem para ver os detalhes. |
| `pedido_pronto` | Seu pedido nº {{1}} está pronto para retirada. Saldo a pagar: {{2}}. Aguardamos você. |
| `lembrete_orcamento` | Seu orçamento nº {{1}} vale até {{2}}. Responda esta mensagem para aprovar ou tirar dúvidas. |
| `lembrete_pagamento` | O pagamento do pedido nº {{1}}, de {{2}}, está em aberto. Se já pagou, envie o comprovante. |

Mais de 24 horas após a última mensagem do cliente, só modelos aprovados podem ser enviados.
O sistema troca para o modelo ou guarda o texto até o cliente responder. O painel conta as
mensagens livres do mês; confirme a franquia e as tarifas na
[página de preços da Meta](https://developers.facebook.com/docs/whatsapp/pricing).

## Operação

Rotina diária (lembretes, vencimentos e reposição), por exemplo no cron:

```
0 9 * * 1-5  cd /caminho/do/projeto && .venv/bin/python -m grafica rotina
```

Cópia de segurança: *Configurações > Baixar cópia* gera um ZIP com o banco e os arquivos. Para
restaurar no Windows:

1. Encerre o programa, na pasta `%LOCALAPPDATA%\Programs\GraficaWhatsApp`, com
   `python\pythonw.exe -I -m grafica parar`.
2. Em `%LOCALAPPDATA%\GraficaWhatsApp`, guarde à parte e remova `grafica.db`, `grafica.db-wal` e
   `grafica.db-shm` (os dois últimos podem não existir).
3. Extraia o ZIP nessa pasta e abra o programa. Valem os usuários e senhas da cópia.

Rode um único processo do servidor.

## Limites atuais

- Não emite nota fiscal; registra o número e mostra um indício de ISS ou ICMS para o contador.
- Gera Pix copia e cola e QR Code com valor, mas o crédito é conferido manualmente.
- O prazo pula fins de semana, feriados nacionais e as folgas cadastradas; carnaval e Corpus Christi
  não são feriados nacionais e precisam ser cadastrados.
- A margem do relatório usa o custo estimado no orçamento, não o custo das compras.
- Na rede local o painel usa HTTP, sem criptografia: use só em rede privada.
- Itens avulsos não reservam material.
- Um pedido novo pode usar o material que outro, aprovado antes, ainda aguarda em quantidade maior.
- No recebimento parcial de uma compra, a conta a pagar é proporcional à quantidade.
- Áudio, vídeo e localização acionam o atendente, mas o conteúdo não aparece no painel; é preciso
  pedir ao cliente que escreva.

## Agentes de melhoria

Em `.claude/agents/` há quatro revisores para o Claude Code, um por área: atendimento, produção,
financeiro e segurança. Eles só analisam e precisam reproduzir cada defeito que apontam. Para usar,
peça, por exemplo: "rode o agente melhoria-financeiro". Os defeitos que já comprovaram estão em
`tests/test_agentes.py`.

## Testes

```bash
pip install -r requirements-dev.txt && python -m pytest
```
