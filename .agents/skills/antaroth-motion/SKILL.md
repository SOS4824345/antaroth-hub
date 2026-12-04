---
name: antaroth-motion
description: Use para animações, efeitos animados, transições, gestos, inércia ou redução de movimento em interfaces atuais e futuras de Antaroth.
---

# Movimento em Antaroth

- Defina o que o movimento comunica na ação ou no estado. Crie efeitos expressivos, fluidos e coerentes com a identidade da superfície. Escolha SVG, CSS ou JavaScript nativos conforme a geometria, a transição ou a interação pedir. Considere uma dependência pesada só quando a abordagem nativa for insuficiente e houver justificativa.
- Planeje o estado final, interrupções por nova interação e uma forma estática de comunicar o mesmo estado. Confira gesto, foco e legibilidade nos tamanhos afetados, além do custo do efeito em aparelhos móveis. Impeccable pode auxiliar a exploração da animação.
- Na roda, leia [geometria e rótulos](../../../js/wheel-art.js) e [interação](../../../js/wheel.js) separadamente. Preserve o encaixe na marca superior, o foco no setor selecionado e a ação separada de abrir ficha. Considere toque rápido após arraste, cancelamento e teclado.
- No hub, o encaixe é imediato e a inércia é desativada se a preferência do sistema ou o controle do hub pedir redução. Consulte [settings.js](../../../js/settings.js) se tocar no controle ou na persistência. Em outras superfícies, confira quais preferências já são aplicadas e preserve a função sem depender do efeito.
