# Ativação oficial de Luccis

Projeto Supabase `wpyisckkgqfqxeixjpqc`. Execute as etapas na ordem e mantenha os resultados administrativos fora do Git. O pacote `comunicacoes` habilita a ficha pela roda, entrada por senha, consulta de Alice e Comunicações. A recuperação de Dados de Alma permanece manual.

## 1. Conferir e aplicar a migração

1. Confirme um backup recuperável no projeto oficial. Abra o **SQL Editor** como administrador e execute [verificar.sql](verificar.sql). Guarde a saída para comparação. O script é somente leitura, verifica ACLs efetivas e mostra impressões de titularidade, documentos, histórico e concessões, sem retornar seus conteúdos. Confirme `alice_confirmada = true` e a linha de Luccis desabilitada, sem titular e na revisão zero.
2. No terminal, use a CLI autenticada na raiz do Hub.

   ```sh
   cd ~/Projetos/antaroth-hub
   supabase link --project-ref wpyisckkgqfqxeixjpqc
   supabase migration list --linked
   supabase db push --dry-run
   ```

   A migração esperada é [20261212120000](../../supabase/migrations/20261212120000_antaroth_luccis_schema.sql). Se a correção idempotente [20261208120000](../../supabase/migrations/20261208120000_antaroth_observatory_function_acls.sql) ainda não constar no histórico, ela pode aparecer antes de Luccis. Prossiga somente se a pré-verificação confirmar as ACLs e o plano listar apenas essas versões esperadas. Se aparecer outra versão, ou se houver versões remotas sem correspondência, reconcilie o histórico antes de aplicar.

   ```sh
   supabase db push
   supabase migration list --linked
   ```

   A CLI registra a migração aplicada em `supabase_migrations.schema_migrations`. Volte ao **SQL Editor** e execute [verificar.sql](verificar.sql) novamente. A versão `20261212120000` e os validadores preservados devem aparecer em estado coerente. Compare todas as linhas da primeira consulta de fichas com a saída anterior. Se uma ficha ativa mudou por uso simultâneo, confirme a origem da mudança pelo histórico antes de avançar. [CLI do Supabase](https://supabase.com/docs/reference/cli/supabase-db-push)

## 2. Criar a conta e vincular Luccis

1. Em **Authentication → Users → Add user → Create new user**, crie `luccis@antaroth.invalid` com **Auto Confirm User**. Digite a senha diretamente no painel. Use a conta confirmada existente se o endereço já estiver cadastrado e a conta pertencer ao jogador.
2. No **SQL Editor**, execute [vincular.sql](vincular.sql). A transação usa a função de transferência existente, exige revisão zero e titularidade vazia e concede a leitura da nova ficha à conta já cadastrada de Alice. O destinatário entra na audiência de Comunicações pela concessão existente.
3. Execute [verificar.sql](verificar.sql) mais uma vez. Os três indicadores finais devem ser verdadeiros. A ficha Luccis deve continuar na revisão zero, sem documento nem histórico. Apenas vínculo, habilitação e concessão de Luccis devem mudar em relação à verificação anterior.

## 3. Enviar e publicar após confirmar o banco

Use o workflow existente com **Settings → Pages → Source → GitHub Actions**. Na raiz do projeto, após confirmar a etapa 2, inclua os arquivos da entrega no commit local.

```sh
git add -- assets/art/luccis-astrum.webp css/luccis.css data/characters.js \
  docs/ativacao-luccis docs/luccis-regras.md eblis-offline-worker.js fichas/luccis.html \
  js/character-sheet-online.js js/eblis-export.js js/luccis-*.js \
  js/observatorio-sheet-view.js js/observatorio-vigilancia.js observatorio/camara/esferas.css \
  supabase/migrations/20261212120000_antaroth_luccis_schema.sql \
  tests/luccis-rules.test.mjs tests/test_luccis.py tests/test_luccis_integration.py \
  tests/site_publico.py tests/test_site_publico.py tests/test_nyara_sync_browser.py tests/test_supabase_pilot.py
git diff --cached --check && git commit -m "Ativa a ficha de Luccis no Antaroth Hub"
git push origin main && gh workflow run pages.yml --ref main -f modo=comunicacoes
```

Confirme a execução de `pages.yml`. Na URL publicada, abra Luccis pela roda, teste a entrada do jogador e confira a revisão vazia. Entre separadamente como Alice e confirme que Luccis e as fichas já concedidas aparecem. Confira Luccis na lista de destinatários de Comunicações e a disponibilidade do cache v11 em perfil de teste.
