# Agentes deste projeto

Abra uma sessão nova do Claude Code nesta pasta e digite `/equipe` seguido do pedido. O coordenador escolhe os agentes. Para chamar um só: "use o agente fiscal-brasil para...".

| Agente | Para quê |
|---|---|
| `consultor-ln` | Fit-gap, especificação, processo e parametrização no LN CE |
| `fiscal-brasil` | CFOP, NF-e e impostos traduzidos em parametrização |
| `testador-uat` | Casos de teste, matriz de cobertura e riscos |
| `tutor-psicanalise` | Conceitos, comparação de escolas, fichamento, prova |
| `revisor-academico` | Erro conceitual, argumento, ABNT e voz do autor |
| `planejador-aposentadoria` | Regras do INSS e patrimônio, agressivo x conservador |
| `redator-autoral` | Texto assinado, versão pronta e comentada |
| `fabricante-de-agentes` | Projeta agentes novos, ou diz quando não vale criar um |
| `revisor-de-fonte` | Confere se norma, citação ou referência existe |

## O que é automático

- `.claude/hooks/guarda_dados.py` barra CPF, CNPJ, NIT e e-mail real antes de gravar ou fazer commit. O repositório é público. A trava não reconhece nome de pessoa, nome de cliente nem salário.
- `.github/workflows/agentes.yml` valida agentes, testes e dado pessoal a cada push.

## Limites

- Nenhum agente tem ferramenta de envio de mensagem. `planejador-aposentadoria` e `fabricante-de-agentes` têm terminal.
- A pesquisa na web pede sua autorização. Se for negada, o agente marca a resposta como não confirmada.

## Novo agente

Peça ao `fabricante-de-agentes`, inclua a rota em `.claude/skills/equipe/SKILL.md` e rode `python3 scripts/validar_agentes.py`.
