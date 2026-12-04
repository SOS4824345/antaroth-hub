# Matriz de verificação

Abra apenas as frentes pertinentes ao diff. Use a [execução local do projeto](../../../../README.md#executar-localmente) para verificação por HTTP.

| Alteração | Evidência esperada |
| --- | --- |
| Roda, atalhos ou abertura de fichas | Selecione setores por clique, arraste, toque e teclado conforme o caminho afetado. Verifique seleção, ação de abrir e retorno de foco. As fichas disponíveis abrem como rota própria e os demais personagens abrem o registro reservado. |
| Rotas, recursos estáticos ou links | Teste por HTTP também sob o subdiretório do GitHub Pages. Verifique a página, o recurso e a navegação que dependem do caminho. |
| Fórmulas e progressão | Rode `node --test tests/<personagem>-rules.test.mjs` com o nome usado em `tests/`. Se afetar uma regra geral ou de classe do Eblis, consulte também `eblis-general-audit.test.mjs` ou `eblis-class-audit.test.mjs`. |
| Interface de ficha ou uso no celular | Valide mudanças visuais em desktop e em 320, 360, 390 e 430 px. Use `python tests/test_eblis.py`, `python tests/test_nyara.py` ou `python tests/test_lexoh.py` conforme a ficha. Para os fluxos mobile compartilhados, use `python tests/test_mobile.py` em Chromium e repita com `ANTAROTH_TEST_BROWSER=webkit`. |
| Armazenamento e versão de formato | Rode `python tests/test_sheet_storage.py`. Verifique um dado anterior à mudança, recarregamento e o cenário de falha ou concorrência atingido. |
| Autenticação e sincronização | Escolha `tests/eblis-cloud-api.test.mjs`, `tests/test_eblis_sync_browser.py`, `tests/test_nyara_sync_browser.py` ou `tests/test_supabase_pilot.py`. A suíte de navegador da Nyara também cobre Lexo’h. Use [fixtures descartáveis](../../../../docs/validacao-supabase-local.md#uso-em-testes-de-navegador). |
| Recursos offline ou HTML exportado | Confira a [lista do cache](../../../../eblis-offline-worker.js) e sua versão quando os recursos do worker mudarem. Teste reabertura sem rede. Se o HTML autossuficiente for afetado, confira abertura, edição e reexportação separadamente. |
