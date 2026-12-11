# Ficha da Nyara

A Bíblia de Antaroth, no dossiê da Nyara em § 6.1, registra que a classe ainda não está estabelecida. As abas de Inventora e Ocultista de *Classes Torres* descrevem classes do sistema. O documento não as atribui à Nyara. A Bíblia também registra que o texto de Ocultista está em elaboração e que o nome de um efeito não confirma essa atribuição.

Até Alice confirmar a classe e apontar a versão autorizada de suas regras, nível, PV máximos, Corrupção máxima, Defesa e BP ficam editáveis. Recursos, usos, habilidades, afinidades, registros das torres, condições e anotações são lançados pela jogadora. O modelo inicial mantém os campos desconhecidos em branco.

## Regras gerais

- O PDF oficial *sistema torres.pdf*, pp. 1–3, define os seis atributos, as 24 perícias e os atributos correspondentes. A ficha calcula o bônus de perícia a partir do atributo e da proficiência, com ajustes manuais recolhidos.
- As reações seguem o PDF na p. 7. Esquiva usa Defesa + BP com proficiência em Reflexos. Bloqueio usa o total de Tenacidade com proficiência. A ficha exibe os valores e aceita ajustes da mestra.
- O deslocamento inicial do sistema é 9 m, conforme a p. 9. A capacidade normal do inventário é 6 + FOR, conforme a p. 11, com ajuste manual. A sobrecarga permite até dois espaços extras. Acima da capacidade normal, a ficha mostra a metade do deslocamento ajustado e orienta aplicar desvantagem nos testes manuais de FOR, AGI e VIG. A ficha preserva cargas importadas ou já registradas acima do máximo e permite reduzi-las.
- Os estados visuais surgem quando a vida registrada chega a zero ou a Corrupção alcança o máximo informado. Habilidades automáticas, recarga por descanso, fórmulas de progressão e inventários excepcionais dependem da confirmação de classe.

## Dados e ativação da conta

O identificador permanente é `nyara` e o documento usa `nyaraVersion: 1`. O IndexedDB, a revisão local, o histórico, a fila e as cópias de segurança usam a mesma infraestrutura do Eblis. O acesso vinculado usa um identificador próprio e chaves de armazenamento distintas. A ficha exportada em HTML funciona offline e mantém o histórico de suas edições em memória durante a sessão. Reexporte o HTML ou o JSON para guardar essas alterações.

## Cadastrar e vincular a conta oficial

A migração `20261129120000_antaroth_nyara_schema.sql` está aplicada no Supabase oficial. A ficha permanece na revisão zero até o primeiro salvamento válido. O validador aceita fichas parcialmente preenchidas e protege fichas já preenchidas contra uma substituição vazia.

1. No painel **Authentication → Users → Add user → Create new user**, use o identificador `nyara@antaroth.invalid`. Escolha a senha diretamente no painel e marque **Auto Confirm User**. Mantenha cadastro público e login anônimo desativados.
2. Abra o **SQL Editor** do mesmo projeto e execute o bloco abaixo. O comando encontra a conta confirmada e vincula exclusivamente a ficha de Nyara. A revisão retornada deve ser zero no primeiro vínculo.

   ```sql
   begin;
   select set_config('antaroth.nyara_account', (
     select id::text from auth.users
     where lower(email) = 'nyara@antaroth.invalid'
       and email_confirmed_at is not null and not is_anonymous
   ), true);
   grant antaroth_sync_admin to current_user with set true;
   set local role antaroth_sync_admin;
   select antaroth_private.transfer_sheet(
     'nyara', null, nullif(current_setting('antaroth.nyara_account', true), '')::uuid,
     true, 'Vínculo inicial da Nyara'
   );
   reset role;
   revoke antaroth_sync_admin from current_user;
   commit;
   ```

3. Selecione Nyara na roda do site e entre usando apenas a senha. Preencha um campo e confira **Salvo na nuvem** em **Arquivo**. Em outro dispositivo, entre com a mesma senha e confirme que o valor aparece. A opção **Continuar neste dispositivo** mantém o acesso local.

A primeira confirmação de regras necessária é o nome da classe da Nyara e a versão da progressão que Alice usa na campanha.

## Validação local

Execute `node --test tests/nyara-rules.test.mjs` e `python tests/test_nyara.py -v`. Repita o segundo com `ANTAROTH_TEST_BROWSER=webkit` para verificar também o WebKit. O teste usa dados fictícios, toca a roda e a navegação, simula o teclado, baixa e importa arquivos, reabre o HTML sem rede e verifica a fila e o conflito no IndexedDB.

Siga a [configuração da instância descartável](validacao-supabase-local.md) para rodar `python tests/test_nyara_sync_browser.py -v`. Duas sessões com a mesma conta fictícia verificam login, reabertura, reconexão após edições concorrentes, resolução de conflito, recuperação de versão remota e saída. O cenário SQL `tests/antaroth-nyara.sql` complementa a cobertura do navegador com isolamento por conta, validação de documentos, histórico e proteção contra ficha vazia. Ele roda somente em uma base descartável provisionada com `tests/antaroth-sync-auth-stub.sql` e as migrações.

O Chrome para Android e o Safari para iOS físicos, incluindo o teclado e o compartilhamento de arquivos dos aparelhos, ainda precisam de conferência.
