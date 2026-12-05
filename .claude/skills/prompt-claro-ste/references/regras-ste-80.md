# Regras STE 80% — checklist de 10

Base: ASD-STE100 Issue 9 (jan/2025), adaptado para prompts em português.
Ao lado de cada check, a regra STE de origem. Passa com **8/10**.

| # | Check | Origem STE | Como corrigir |
|---|---|---|---|
| 1 | Uma instrução por frase | Uma ação por frase em procedimentos | Quebre "faça X e também Y" em duas frases |
| 2 | Instruções com até 20 palavras | Máx. 20 palavras em procedimentos | Corte adjetivos; mova o porquê para a frase seguinte |
| 3 | Contexto com até 25 palavras por frase | Máx. 25 palavras em descrições | Divida em duas frases |
| 4 | Imperativo nas instruções | Imperativo em instruções | "Liste", "Compare", "Escreva" — não "seria bom listar" |
| 5 | Voz ativa | Voz ativa | "Você classifica os riscos" — não "os riscos devem ser classificados" |
| 6 | Um termo, um significado | Uma palavra = um sentido | Escolha "relatório" e não alterne com "documento"/"material" |
| 7 | Termos técnicos definidos uma vez | Technical nouns/verbs | Defina sigla ou termo de domínio no primeiro uso |
| 8 | Restrição antes da consequência | Warnings/cautions: comando primeiro | "Não invente dados. Sem dado, escreva [A CONFIRMAR]." |
| 9 | Sequência em lista numerada | Passos sequenciais em lista | Numere quando a ordem importa |
| 10 | Parágrafo com um tema, até 6 frases | Um tópico por parágrafo | Separe por bloco (Contexto, Objetivo...) |

## O que fica de fora (os 20%)

- **Dicionário de ~900 palavras aprovadas.** Não se aplica: prompts em
  português e vocabulário de domínio são necessários.
- **Proibição de explicar o porquê.** Em prompt, a razão melhora a execução.
  Mantenha em meia frase.
- **Neutralidade total de tom.** Uma frase de intenção humana é permitida
  no Contexto.

## Sinais de robótico (revise se aparecerem)

- Todas as frases com o mesmo tamanho e a mesma abertura.
- "SEMPRE", "NUNCA", "OBRIGATÓRIO" em sequência.
- Persona inflada ("especialista de classe mundial com 30 anos").
- 10/10 no checklist com zero frase de intenção.

## Fonte

ASD-STE100 Issue 9 — download gratuito em
https://www.asd-europe.org/standards-specifications/simplified-technical-english/download-asd-ste-100
Limites de 20/25 palavras confirmados em fontes secundárias; o limite de 6
frases por parágrafo aparece só em guias de terceiros — confira no texto
oficial antes de citar como regra do padrão.
