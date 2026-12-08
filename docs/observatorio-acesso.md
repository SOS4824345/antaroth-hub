# Acesso de leitura ao Observatório

A Câmara usa o Supabase Auth por senha com o identificador interno `alice@antaroth.invalid`. A conta oficial ainda precisa ser criada. O identificador público serve para a entrada e a autorização é definida pelo UUID da conta no banco.

## Contrato de acesso

A migração `20261204120000_antaroth_observatory_readonly.sql` cria uma configuração privada de observador único, sem inserir uma conta nem conceder acesso. O administrador continua a escolher as fichas na tabela privada `sheet_read_grants`. As concessões passam a valer somente pela RPC `antaroth_observe_sheets`. A leitura direta das fichas e do histórico continua restrita aos titulares.

A RPC pública é `SECURITY INVOKER` e só aceita o papel `authenticated`. Uma função privada projeta as colunas da ficha atual usando um papel interno sem login, sem escrita e sujeito a RLS. O filtro usa a concessão por ficha e o vínculo remoto habilitado. Outro helper privado valida a identidade, a sessão vigente e a separação da titularidade. Um usuário sem permissão recebe recusa mesmo que envie uma requisição válida direto à Data API. A RPC devolve apenas identificador do personagem, documento atual, revisão, versão do formato e data de sincronização. Os identificadores das contas e o histórico ficam fora da resposta.

Use `POST /rest/v1/rpc/antaroth_observe_sheets` com corpo `{}`, chave pública do projeto e o token da própria sessão. A revogação da sessão pelo Supabase bloqueia o próximo acesso mesmo que o JWT ainda esteja dentro da validade.

## Testes descartáveis

Use os binários e as variáveis de ambiente descritos em [Validação local do Supabase](validacao-supabase-local.md). Execute os testes a partir da raiz do projeto.

```sh
python tests/test_observatorio_api.py -v
python tests/test_supabase_pilot.py -v
```

O teste do Observatório sobe Auth e PostgREST reais em loopback, usa o salvamento dos jogadores para preencher as três fichas fictícias e verifica consultas e tentativas de escrita diretamente pela API. Também cobre sessões ausentes, expiradas, revogadas ou associadas a outro usuário. Os testes encerram e removem a base temporária ao terminar.

Para experimentar a interface usando dados fictícios, execute o lançador na raiz do projeto.

```sh
python tests/servir_observatorio.py
```

Ele informa o endereço em loopback e o caminho privado das senhas fictícias. Abra o endereço, leia o arquivo de modo `0600` e digite a senha de Alice ao fim do Despertar. Use `--port` para selecionar outra porta. A cópia HTTP serve arquivos públicos selecionados e inclui as três fichas com a configuração pública substituída pela da fixture. Encerre com Ctrl+C para remover a cópia, o banco e o arquivo de senhas. Veja [Comunicações](observatorio-comunicacoes.md) para experimentar as contas dos jogadores.

Para integrar testes externos, mantenha uma fixture ativa com `python tests/test_observatorio_api.py --serve /caminho/privado/observatorio-fixture.json`. Escreva o JSON em um diretório privado fora do checkout e da raiz HTTP. Cada execução cria uma nova base e novas senhas.

## Ativação oficial após autorização

Use o [procedimento de ativação e recuperação](observatorio-integracao.md) para coordenar a publicação e conferir os pré-requisitos. O SQL abaixo trata somente do vínculo e das concessões de Alice.

1. Confirme o backup recuperável, a compatibilidade do Auth hospedado e as permissões da função de migração sobre `auth.sessions`. Confira a superfície da Data API e mantenha apenas os esquemas previstos expostos. Compare a leitura e a sincronização dos titulares em um ambiente descartável antes de aplicar a migração.
2. Aplique a migração mediante autorização específica. Crie manualmente a conta confirmada `alice@antaroth.invalid` no painel de Auth, com a senha escolhida pela mestra. Mantenha o cadastro público e o acesso anônimo desativados.
3. Confirme o UUID no painel e registre-o como observador. Na mesma transação, conceda leitura somente às fichas explicitamente autorizadas. O exemplo abaixo pressupõe autorização para Eblis, Nyara e Lexo’h. A transação falha se a conta não estiver confirmada, se for anônima ou se já for titular de uma ficha.

   ```sql
   begin;

   do $$
   declare observer uuid := '<UUID confirmado da mestra>'::uuid;
   begin
     if not exists (
       select 1 from auth.users
       where id = observer and email = 'alice@antaroth.invalid'
         and email_confirmed_at is not null and not is_anonymous
     ) or exists (select 1 from public.antaroth_sheets where owner_id = observer) then
       raise exception 'OBSERVATORY_ACCOUNT_INVALID';
     end if;

     insert into antaroth_private.observatory_operator (user_id) values (observer);
     insert into antaroth_private.sheet_read_grants (reader_id, character_id)
     values (observer, 'eblis'), (observer, 'nyara'), (observer, 'lexoh');
   end
   $$;

   commit;
   ```

4. Valide no projeto oficial o acesso a cada ficha autorizada, a recusa do jogador ou visitante ao endpoint da Câmara e a saída da conta. Faça verificações na produção apenas no escopo aprovado. O pacote do Pages reutiliza a configuração pública oficial das fichas quando o Observatório é habilitado mediante autorização separada.

Para suspender o Observatório, remova o vínculo da tabela privada `observatory_operator` e revogue as sessões da conta no Auth. Revogue concessões individuais removendo suas linhas em `sheet_read_grants`. Essas ações não alteram as fichas.

[Documentação de RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Sessões do Supabase Auth](https://supabase.com/docs/guides/auth/sessions) · [Autenticação por senha](https://supabase.com/docs/guides/auth/passwords)
