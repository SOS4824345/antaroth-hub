# Comunicações do Observatório

## Experimente no ambiente descartável

Com os binários locais descritos em [Validação do Supabase](validacao-supabase-local.md), rode:

```sh
python tests/servir_observatorio.py
```

O lançador mostra o endereço e o arquivo privado com as senhas fictícias. Abra o Observatório como Alice e as fichas de Eblis, Nyara e Lexo’h em sessões separadas. A cópia de teste usa somente Auth e PostgREST no loopback. O arquivo de senhas fica fora da raiz HTTP e é descartado ao encerrar o lançador.

No Observatório, selecione um personagem e abra **Comunicações**. O destinatário privado vem do personagem em foco. Para um coletivo, confira os nomes e marque a confirmação antes de enviar. A lista de enviados mostra a fixação e a confirmação de leitura por destinatário.

Na ficha, **Mensagens** mostra o total de não lidas. A notificação durante a sessão exibe apenas a chegada de uma mensagem. Para registrar a leitura, abra a mensagem e escolha **Confirmar leitura**.

## Contrato

- As tabelas privadas de mensagens e recibos são independentes de fichas, revisões e backups. O servidor grava conteúdo e audiência na mesma transação. A audiência registra o personagem e a conta autorizada no momento do envio.
- A RPC confere a audiência coletiva confirmada na interface. Se o conjunto de personagens aptos mudar, recusa o envio e exige nova confirmação.
- O identificador da operação torna o reenvio da mesma operação idempotente. Se a resposta se perder, a interface conserva esse identificador enquanto o rascunho estiver aberto na mesma sessão. Após recarregar, confira **Mensagens enviadas** antes de reenviar um rascunho reconstruído.
- Somente o destinatário autenticado pode confirmar a leitura. A primeira confirmação fica registrada. O servidor valida a sessão ativa em cada chamada e a saída limpa as mensagens da memória e da interface.
- As fichas consultam a caixa a cada oito segundos quando a aba está visível e ao voltar à rede. O histórico continua no banco e reaparece após recarregar. A interface não grava as mensagens no IndexedDB, no cache do site ou em backups.
- Foi avaliado Postgres Changes do Supabase Realtime. A consulta autenticada atende o fluxo sem adicionar publicação de tabelas, canais ou um caminho alternativo de entrega de conteúdo privado. [Supabase Realtime e RLS](https://supabase.com/docs/guides/realtime/postgres-changes)

## Validação e ativação futura

Execute `python tests/test_comunicacoes_api.py -v`, o teste do Observatório e a regressão do Supabase local. Os testes usam contas e mensagens fictícias, verificam o acesso permitido e as tentativas indevidas pela API, além da independência entre mensagens e fichas.

A validação em Chromium usou sessões separadas para Alice e os três jogadores, com a interface renderizada no desktop e em larguras de 320, 360, 390 e 430 pixels. Foram exercitados o envio individual e coletivo, o aviso sem conteúdo privado, a confirmação explícita, o retorno da conexão, o reenvio após perda da resposta e o histórico após recarregar. Os tamanhos móveis foram emulados.

Siga o [procedimento de ativação e recuperação](observatorio-integracao.md). Após validar a API oficial, o workflow manual de publicação habilita as Comunicações na Câmara e nas três fichas quando executado em modo `comunicacoes`.
