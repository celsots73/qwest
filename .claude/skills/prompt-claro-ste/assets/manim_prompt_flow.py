"""Cena Manim no estilo 3Blue1Brown para a skill prompt-claro-ste.

Mostra o prompt confuso, transforma-o nos blocos claros e destaca o fluxo.
Preencha ANTES e BLOCOS com o conteúdo real.

Render:  manim -qh manim_prompt_flow.py PromptClaro
"""
from manim import (
    BLUE_C, DOWN, GREY_B, LEFT, UP, YELLOW, Arrow, Create, FadeIn, FadeOut,
    LaggedStart, RoundedRectangle, Scene, Text, Transform, VGroup, Write,
)

ANTES = (
    "Preciso que você faça uma análise bem completa\n"
    "dos indicadores e veja o que dá pra melhorar\n"
    "e também monte algo pra diretoria..."
)

# (rótulo, texto curto do bloco: no máximo ~8 palavras por linha)
BLOCOS = [
    ("Contexto", "Gestor de FM. Diretoria decide orçamento."),
    ("Objetivo", "Onde a manutenção perde dinheiro."),
    ("Instruções", "Ler · Identificar 3 · Estimar · Propor"),
    ("Restrições", "Só dados da planilha. [A CONFIRMAR]"),
    ("Formato", "1 página, tabela + 3 linhas."),
    ("Qualidade", "Diretor decide em 2 minutos."),
]

FONTE = "Inter"


class PromptClaro(Scene):
    def construct(self):
        self.camera.background_color = "#0f0f0f"

        titulo = Text("Mesmo pedido. Outra clareza.", font=FONTE, weight="BOLD").scale(0.7)
        titulo.to_edge(UP)
        self.play(Write(titulo))

        antes = Text(ANTES, font=FONTE, color=GREY_B, line_spacing=0.9).scale(0.45)
        self.play(FadeIn(antes, shift=UP * 0.3))
        self.wait(1.2)

        blocos = VGroup()
        for rotulo, texto in BLOCOS:
            caixa = RoundedRectangle(corner_radius=0.12, width=9.5, height=0.72,
                                     stroke_color=BLUE_C, stroke_width=2)
            nome = Text(rotulo, font=FONTE, color=YELLOW, weight="BOLD").scale(0.36)
            corpo = Text(texto, font=FONTE).scale(0.36)
            nome.move_to(caixa.get_left() + [1.25, 0, 0])
            corpo.next_to(nome, buff=0.5).align_to(caixa.get_left() + [2.6, 0, 0], LEFT)
            blocos.add(VGroup(caixa, nome, corpo))
        blocos.arrange(DOWN, buff=0.2).next_to(titulo, DOWN, buff=0.45)

        self.play(Transform(antes, blocos[0]), run_time=1.4)
        self.remove(antes)
        self.add(blocos[0])
        self.play(LaggedStart(*[FadeIn(b, shift=LEFT * 0.4) for b in blocos[1:]], lag_ratio=0.35))

        setas = VGroup(*[
            Arrow(blocos[i].get_bottom(), blocos[i + 1].get_top(), buff=0.02,
                  stroke_width=3, color=YELLOW, max_tip_length_to_length_ratio=0.5)
            for i in range(len(blocos) - 1)
        ])
        self.play(LaggedStart(*[Create(s) for s in setas], lag_ratio=0.2))
        self.wait(0.6)

        fecho = Text("Uma ideia por frase. Um termo, um sentido.",
                     font=FONTE, color=YELLOW).scale(0.45).to_edge(DOWN)
        self.play(Write(fecho))
        self.wait(2)
        self.play(FadeOut(VGroup(titulo, blocos, setas, fecho)))
