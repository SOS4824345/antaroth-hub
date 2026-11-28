# Validação local do Supabase

O teste inicia versões oficiais de Supabase Auth e PostgREST, um cluster PostgreSQL descartável. Os processos atendem somente em loopback. O PostgreSQL aceita conexões pelo socket no diretório temporário privado. O teste aplica as migrações do repositório na base vazia e encerra os serviços ao terminar. Ele não carrega credenciais de projetos hospedados.

Use os binários nativos de [Supabase Auth v2.199.0](https://github.com/supabase/auth/releases/tag/v2.199.0), [PostgREST v16.6](https://github.com/PostgREST/postgrest/releases/tag/v16.6) e PostgreSQL 18.7 ou compatível. Extraia os downloads fora do repositório. A distribuição do Auth deve incluir o diretório `migrations`. Defina os caminhos e execute com Python 3.10 ou posterior. Se o PostgreSQL estiver extraído sem instalação no sistema, indique o diretório de bibliotecas em `ANTAROTH_PG_LIBRARY_PATH`.

```sh
export ANTAROTH_PG_BIN=/caminho/postgresql/bin
export ANTAROTH_AUTH_BIN=/caminho/auth/auth
export ANTAROTH_AUTH_MIGRATIONS=/caminho/auth/migrations
export ANTAROTH_DATA_BIN=/caminho/postgrest/postgrest
python tests/test_supabase_pilot.py -v
```

O cenário cria duas contas fictícias com a API administrativa, entra por senha e exercita a Data API com JWTs reais do Auth. Ele verifica cadastro bloqueado, senha incorreta, escopo da conta, acesso anônimo, escrita direta recusada, esquema privado indisponível via REST, migração inicial, ficha vazia, reenvio idempotente, atomicidade após falha do histórico, dois gravadores concorrentes, restauração, recusa de token expirado, renovação e encerramento de sessão. Também verifica acesso de leitura após concessão explícita e transferência preservando o histórico.

## Uso em testes de navegador

Com o Playwright instalado e os mesmos caminhos de binários, execute o cenário integrado. O teste inicia sua própria fixture e serve uma cópia do site em um subdiretório descartável com a sincronização habilitada.

```sh
python tests/test_eblis_sync_browser.py
ANTAROTH_TEST_BROWSER=webkit python tests/test_eblis_sync_browser.py
```

O cenário usa perfis separados de desktop e de smartphone com a mesma conta fictícia. Chrome Android, Safari iOS e o teclado virtual de dispositivos físicos ainda precisam de conferência. No teste móvel do HTML exportado, o WebKit para Linux usa bloqueio de HTTP e HTTPS, pois a emulação offline desse motor impede também URLs `file://`.

Para manter uma instância descartável ativa em testes manuais, execute `python tests/test_supabase_pilot.py --serve /caminho/privado/fixture.json`. O arquivo tem modo `0600` e inclui uma senha descartável gerada para o teste. Copie somente `url` e `publishableKey` para a configuração de uma cópia local do site. Digite a senha descartável no formulário do Eblis. Pressione Ctrl+C para encerrar os serviços. Mantenha o arquivo fora da raiz servida e do Git.

A validação usa Auth e PostgREST reais com um roteador local no lugar do gateway hospedado. Confirme o gateway e o comportamento da sessão em Android e iOS físicos antes da publicação.

## Cadastrar e vincular Eblis no projeto oficial

O projeto `wpyisckkgqfqxeixjpqc` já tem as migrações registradas e o cadastro público e anônimo desativado. A exceção ao backup inicial foi autorizada após a confirmação de que o projeto estava vazio. Para futuras mudanças, confirme um backup recuperável antes de modificar o banco. [Backups do banco](https://supabase.com/docs/guides/platform/backups)

1. Em **Authentication → Users → Add user**, escolha **Create new user**. Use `eblis@antaroth.invalid`, digite a senha diretamente no painel e marque **Auto Confirm User**. [Criação administrativa de usuários](https://supabase.com/docs/reference/javascript/auth-admin-createuser)
2. Copie o UUID mostrado na conta e abra o **SQL Editor** no projeto Antaroth. Substitua o marcador pelo UUID e execute o bloco inteiro. A autorização para assumir o papel administrativo vale só durante o vínculo. O retorno esperado no primeiro vínculo é a revisão zero.

   ```sql
   begin;
   grant antaroth_sync_admin to current_user with set true;
   set local role antaroth_sync_admin;
   select antaroth_private.transfer_sheet(
     'eblis', null, '<UUID do usuário de Eblis>'::uuid, true, 'Vínculo inicial do Eblis'
   );
   reset role;
   revoke antaroth_sync_admin from current_user;
   commit;
   ```

3. Abra o site via HTTP local ou HTTPS, selecione Eblis na roda e teste a senha. Em outro perfil ou dispositivo, faça a primeira entrada com a mesma senha e confira a sincronização. Verifique também a saída, a confirmação de migração e os backups HTML e JSON. A publicação do site exige autorização separada.

Para interromper os envios, um administrador pode desabilitar o acesso remoto da ficha. Mantenha a versão conectável disponível enquanto o jogador exporta as alterações pendentes. A configuração `null` abre a ficha local original e preserva a cópia vinculada no IndexedDB para retomada posterior. Preserve o histórico remoto. Ao alterar os arquivos usados offline, atualize a lista e a versão do cache em `eblis-offline-worker.js`.
