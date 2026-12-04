---
name: antaroth-data
description: Use com prioridade quando uma mudança puder afetar a integridade das fichas, armazenamento, sincronização, autenticação, histórico, backups ou dados legados.
---

# Integridade dos dados

- Dê prioridade à preservação das informações dos jogadores. Se uma proposta visual, funcional ou de conveniência técnica comprometer dados existentes, ajuste a proposta ou suspenda a operação arriscada até haver uma alternativa segura.
- Identifique a cópia afetada, local, vinculada à conta ou HTML autossuficiente, e as versões dos formatos envolvidos. Distinga revisão local e remota e preserve o isolamento por projeto, conta e personagem. Confirme gravações só após a transação. Na sincronização, preserve a atomicidade da ficha, do histórico e da fila local e o identificador e conteúdo de uma operação já em trânsito.
- Preserve campos legados, rascunhos e cópias preventivas. Revisão zero confirmada representa uma ficha remota vazia. Falha de leitura preserva a cópia local e impede envio baseado nela. Em conflito, preserve a base e as versões local e remota até resolução. Valide formato, versão e tamanho antes da prévia e confirmação de importação. Leia somente o bloco JSON inerte de HTML importado. Preserve descrições, campos desconhecidos e saldos ausentes. Planeje recuperação e exportação antes de mudar o armazenamento.
- Consulte [o contrato de sincronização](../../../docs/arquitetura-sincronizacao.md) e confirme os pontos de entrada e testes atuais do personagem antes de aplicar notas do piloto. Para formato e persistência locais, comece por [sheet-format.js](../../../js/sheet-format.js), [sheets.js](../../../js/sheets.js) e [storage.js](../../../js/storage.js). Isole o IndexedDB nesse módulo e reuse o autosave compartilhado. Preserve `preferences` e `characterSheets` da versão 1, migrando registros sob demanda. Confira a revisão na transação que grava ficha, histórico e cópia preventiva.
- Valide recuperação, reenvio ou isolamento conforme o risco, com dados fictícios e ambientes descartáveis. Use [a validação local](../../../docs/validacao-supabase-local.md#uso-em-testes-de-navegador) para sincronização. Verifique backup e possibilidade de recuperação antes de uma operação oficial autorizada. A [ordem de decisão](../../../AGENTS.md#ordem-de-decisão) define as autorizações exigidas.

Quando a alteração atingir autenticação, histórico ou estados de salvamento, use as seções correspondentes do [contrato de sincronização](../../../docs/arquitetura-sincronizacao.md). Preserve a exportação JSON e HTML independente da conta e da rede. Confira o formato por personagem, inclusive `nyaraVersion: 1`, e preserve a revisão zero até o primeiro salvamento com conteúdo.
