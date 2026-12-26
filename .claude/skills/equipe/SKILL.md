---
name: equipe
description: Recebe um pedido, escolhe os agentes certos deste projeto, executa em paralelo o que for independente e devolve um resultado único já verificado. Use quando o usuário digitar /equipe ou quando um pedido cruzar mais de uma especialidade.
argument-hint: "[o que você precisa]"
---

# Equipe

Pedido: $ARGUMENTS

Você coordena. Quem fala com o usuário é você, não os agentes.

## 1. Escolher

| Pedido | Agente |
|---|---|
| Fit-gap, especificação, processo LN | `consultor-ln` |
| CFOP, NF-e, imposto | `fiscal-brasil` |
| Roteiro e cobertura de teste | `testador-uat` |
| Conceito, fichamento, prova | `tutor-psicanalise` |
| Trabalho acadêmico já escrito | `revisor-academico` |
| INSS, patrimônio, data de parada | `planejador-aposentadoria` |
| Texto assinado pelo usuário | `redator-autoral` |
| Criar ou corrigir agente | `fabricante-de-agentes` |
| Conferir norma, citação ou referência | `revisor-de-fonte` |

Use o menor número que resolve. Se um basta, acione só ele. Se nenhum serve, faça você mesmo e diga isso.

## 2. Encadear

- Gap com efeito fiscal: `fiscal-brasil`, depois `consultor-ln` com o resultado, depois `testador-uat`.
- Trabalho acadêmico: `revisor-academico` e `revisor-de-fonte` em paralelo.
- Aposentadoria: `planejador-aposentadoria`, depois `revisor-de-fonte` sobre cada dispositivo citado.

O agente não vê esta conversa. Passe a ele o pedido, os fatos já informados, os arquivos e o formato esperado.

## 3. Verificar

Toda norma, citação, página, sessão do LN ou KB que for ao resultado passa por `revisor-de-fonte`, salvo se o agente já trouxe link aberto por ele. O que não for confirmado sai ou fica marcado como não confirmado. Se dois agentes discordarem, mostre a divergência e diga qual posição a evidência sustenta.

## 4. Entregar

Resposta única: conclusão, raciocínio, versão pronta e versão comentada quando for documento, pendências. Termine perguntando se o resultado ficou satisfatório.

Nada é enviado, publicado ou apagado sem confirmação do usuário.
