---
name: prompt-claro-ste
description: >-
  Escreve ou reescreve prompts com ~80% de aderência ao ASD-STE100 (Simplified
  Technical English): claros, limpos, sem soar robóticos. Entrega o prompt
  final mais um diagrama HTML do fluxo do prompt; quando pedirem vídeo, gera
  cena Manim no estilo 3Blue1Brown. Use sempre que Celso pedir "escreve um
  prompt", "melhora esse prompt", "deixa esse prompt mais claro", "prompt
  pra Claude/GPT/Midjourney", "monta o prompt de...", ou colar um prompt
  confuso pedindo revisão — mesmo sem citar STE. Não é a skill de conteúdo
  de marca (content-creation-multi-format) nem de humanizar texto final
  (humanizer): aqui o leitor é um modelo de IA ou um executor técnico.
---

# Prompt Claro STE — 80% de clareza, 100% humano

## Premissa

O ASD-STE100 (Issue 9, jan/2025) tem 53 regras e um dicionário de ~900
palavras. Aplicado a 100%, o texto fica correto e frio. Esta skill adota o
**núcleo estrutural** do STE (as regras que eliminam ambiguidade) e **solta o
dicionário** (o que deixa a voz natural). Resultado alvo: um prompt que o
modelo executa sem adivinhar e que uma pessoa lê sem estranhar.

"80%" aqui é mensurável: o prompt passa em **8 de 10** checks da
`references/regras-ste-80.md`. Menos de 8, reescreva. 10 de 10 costuma
indicar texto robótico — revise o tom.

## Fluxo (Kanso: faça só o necessário)

1. **Escutar.** Identifique: para qual modelo/ferramenta, qual entregável,
   quem usa o resultado. Falta dado crítico → pergunte uma vez, no máximo 2
   perguntas. Não invente contexto.
2. **Estruturar** nos 6 blocos, nesta ordem (omita bloco vazio):
   | Bloco | Pergunta que responde |
   |---|---|
   | Contexto | Quem sou, para quem é, por que importa |
   | Objetivo | Qual resultado, em uma frase |
   | Instruções | Passos, um por frase, no imperativo |
   | Restrições | O que não fazer e o que fazer no lugar |
   | Formato | Forma exata da saída |
   | Critério de qualidade | Como saber que ficou bom |
3. **Aplicar as regras 80%** (`references/regras-ste-80.md`).
4. **Pontuar** os 10 checks. Mostre a nota só se Celso pedir.
5. **Entregar** (ver Saída).

## Regras de voz (os 20% soltos)

- Português natural. Use o vocabulário do domínio (FM, WaFlow, andragogia)
  sem limitar a um dicionário.
- Explique o porquê de restrições importantes em meia frase — o modelo
  generaliza melhor com motivo do que com ordem seca.
- Permita uma frase de intenção no Contexto ("Quero que o gestor termine a
  leitura sabendo o que fazer segunda-feira").
- Evite MAIÚSCULAS de ênfase, "SEMPRE/NUNCA" em cascata e jargão de IA
  ("atue como um especialista de classe mundial").

## Saída

Padrão, nesta ordem e sem preâmbulo:

1. **Prompt final** em bloco de código, pronto para copiar.
2. **Diagrama HTML** do prompt: preencha `assets/diagrama-prompt.html`
   (troque o conteúdo de cada nó e o título; mantenha tokens de cor e
   estrutura). Salve como arquivo e, quando o ambiente permitir, publique
   como Artifact.
3. **Uma linha** com o principal ajuste feito (ex.: "quebrei 3 instruções
   compostas e fixei o termo 'relatório'").

Quando Celso pedir **só o texto**, entregue apenas o item 1.

### Quando pedirem vídeo

Use `assets/manim_prompt_flow.py` (Manim Community, estética 3Blue1Brown:
fundo escuro, azul/amarelo, construção progressiva, transformação do
"antes" no "depois"). Preencha `ANTES` e `BLOCOS` com o conteúdo
real. Render:

```bash
pip install manim            # requer cairo/pango no sistema
manim -qh manim_prompt_flow.py PromptClaro   # 1080p
```

Texto em cena: máximo ~8 palavras por linha, para leitura em vídeo curto.
Para narração/roteiro do vídeo, combine com `mini-aula-video` ou
`vox-explainer`.

## Exemplo curto

Antes:
> Preciso que você faça uma análise bem completa dos indicadores de
> manutenção e veja o que dá pra melhorar e também monte algo para
> apresentar pra diretoria, de forma bem profissional.

Depois:
```
Contexto: sou gestor de Facility Management. A diretoria decide o orçamento
de manutenção na próxima reunião.

Objetivo: mostrar onde a manutenção perde dinheiro e o que mudar primeiro.

Instruções:
1. Leia a planilha de indicadores anexa.
2. Identifique os 3 indicadores com pior tendência nos últimos 6 meses.
3. Para cada um, estime o custo mensal da perda.
4. Proponha uma ação por indicador, com responsável e prazo.

Restrições: use só os dados da planilha. Se faltar dado, escreva
[A CONFIRMAR] — a diretoria vai cobrar a origem de cada número.

Formato: 1 página, tabela com indicador | custo | ação | responsável |
prazo, seguida de 3 linhas de conclusão.

Critério de qualidade: um diretor entende a decisão em 2 minutos.
```
